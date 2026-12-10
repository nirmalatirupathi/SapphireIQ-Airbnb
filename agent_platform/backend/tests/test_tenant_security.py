import os

import pytest
import jwt
from fastapi.testclient import TestClient
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import func, select

from app.core.config import Settings
from app.main import create_app
from app.security import oidc
from app.tools.models import BusinessTask


def _oidc_test_settings() -> Settings:
    return Settings(
        auth_mode="oidc",
        oidc_issuer="https://identity.example.test/",
        oidc_audience="agent-platform",
        oidc_jwks_url="https://identity.example.test/jwks",
        database_url="sqlite:///:memory:",
    )


def test_oidc_tenants_cannot_read_or_approve_each_others_records(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.security.oidc._decode_token",
        lambda token, _settings: {
            "sub": f"user-{token}",
            "tenant_id": token,
            "roles": ["approver"],
        },
    )
    settings = Settings(
        auth_mode="oidc",
        oidc_issuer="https://identity.example.test/",
        oidc_audience="agent-platform",
        oidc_jwks_url="https://identity.example.test/jwks",
        database_url="sqlite:///:memory:",
    )
    with TestClient(create_app(settings)) as client:
        tenant_a_headers = {"Authorization": "Bearer tenant-a"}
        tenant_b_headers = {"Authorization": "Bearer tenant-b"}
        saved = client.post(
            "/api/memory/knowledge",
            headers=tenant_a_headers,
            json={"content": "Tenant A confidential planning note."},
        )
        pending = client.post(
            "/api/tools/enterprise_task/execute",
            headers=tenant_a_headers,
            json={"input": {"action": "create", "title": "Tenant A task"}},
        )

        assert saved.status_code == 201
        assert pending.status_code == 202, pending.text
        assert client.get("/api/memory/knowledge", headers=tenant_b_headers).json()[
            "memories"
        ] == []
        assert client.get("/api/tools/executions", headers=tenant_b_headers).json() == []
        assert (
            client.post(
                f"/api/tools/executions/{pending.json()['id']}/approval",
                headers=tenant_b_headers,
                json={"decision": "approve"},
            ).status_code
            == 404
        )
        approved = client.post(
            f"/api/tools/executions/{pending.json()['id']}/approval",
            headers=tenant_a_headers,
            json={"decision": "approve"},
        )
        assert approved.status_code == 200
        assert client.get("/api/tools/executions", headers=tenant_b_headers).json() == []


def test_tenant_isolation_covers_conversations_and_workflow_runs(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.security.oidc._decode_token",
        lambda token, _settings: {
            "sub": f"user-{token}",
            "tenant_id": token,
            "roles": ["approver"],
        },
    )
    with TestClient(create_app(_oidc_test_settings())) as client:
        tenant_a_headers = {"Authorization": "Bearer tenant-a"}
        tenant_b_headers = {"Authorization": "Bearer tenant-b"}
        chat = client.post(
            "/api/chat", headers=tenant_b_headers, json={"message": "A private tenant conversation"}
        )
        workflow = client.post(
            "/api/workflows/runs",
            headers=tenant_b_headers,
            json={
                "workflow_type": "task_planning_execution",
                "objective": "Prepare a private tenant action",
                "task_title": "Tenant B private task",
            },
        )
        assert chat.status_code == 200
        assert workflow.status_code == 202
        conversation_id = chat.json()["conversation_id"]
        run_id = workflow.json()["id"]
        assert client.get(
            f"/api/memory/conversations/{conversation_id}", headers=tenant_a_headers
        ).status_code == 404
        assert client.get(
            f"/api/workflows/runs/{run_id}", headers=tenant_a_headers
        ).status_code == 404
        assert client.post(
            f"/api/workflows/runs/{run_id}/approval",
            headers=tenant_a_headers,
            json={"decision": "approve"},
        ).status_code == 404
        assert client.get(
            f"/api/memory/conversations/{conversation_id}", headers=tenant_b_headers
        ).status_code == 200
        assert client.get(
            f"/api/workflows/runs/{run_id}", headers=tenant_b_headers
        ).status_code == 200


def test_oidc_protected_api_rejects_missing_bearer_token() -> None:
    settings = Settings(
        auth_mode="oidc",
        oidc_issuer="https://identity.example.test/",
        oidc_audience="agent-platform",
        oidc_jwks_url="https://identity.example.test/jwks",
        database_url="sqlite:///:memory:",
    )
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/workflows/runs")
    assert response.status_code == 401


@pytest.mark.parametrize(
    ("endpoint", "payload"),
    [
        (
            "/api/workflows/runs",
            {
                "workflow_type": "task_planning_execution",
                "objective": "Prepare a task for authorized approval",
                "task_title": "Role-gated workflow task",
            },
        ),
        (
            "/api/tools/enterprise_task/execute",
            {"input": {"action": "create", "title": "Role-gated tool task"}},
        ),
    ],
)
def test_same_tenant_member_cannot_approve_mutations(
    monkeypatch, endpoint: str, payload: dict
) -> None:
    monkeypatch.setattr(
        "app.security.oidc._decode_token",
        lambda _token, _settings: {
            "sub": "ordinary-member",
            "tenant_id": "tenant-a",
            "roles": ["member"],
        },
    )
    with TestClient(create_app(_oidc_test_settings())) as client:
        headers = {"Authorization": "Bearer member-token"}
        pending = client.post(endpoint, headers=headers, json=payload)
        assert pending.status_code == 202, pending.text
        execution_id = pending.json()["id"]
        approval_path = (
            f"/api/tools/executions/{execution_id}/approval"
            if endpoint.startswith("/api/tools/")
            else f"/api/workflows/runs/{execution_id}/approval"
        )
        for decision in ("approve", "reject"):
            response = client.post(
                approval_path,
                headers=headers,
                json={"decision": decision},
            )
            assert response.status_code == 403, response.text

        with client.app.state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(BusinessTask)) == 0


def test_approver_role_can_approve_workflow_mutation(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.security.oidc._decode_token",
        lambda _token, _settings: {
            "sub": "designated-approver",
            "tenant_id": "tenant-a",
            "roles": ["approver"],
        },
    )
    with TestClient(create_app(_oidc_test_settings())) as client:
        headers = {"Authorization": "Bearer approver-token"}
        pending = client.post(
            "/api/workflows/runs",
            headers=headers,
            json={
                "workflow_type": "task_planning_execution",
                "objective": "Create a business task after approval",
                "task_title": "Approved workflow task",
            },
        )
        assert pending.status_code == 202
        approved = client.post(
            f"/api/workflows/runs/{pending.json()['id']}/approval",
            headers=headers,
            json={"decision": "approve"},
        )
        assert approved.status_code == 200, approved.text
        assert approved.json()["approved_by"] == "designated-approver"


def test_approver_role_can_approve_tool_mutation(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.security.oidc._decode_token",
        lambda _token, _settings: {
            "sub": "designated-approver",
            "tenant_id": "tenant-a",
            "roles": ["approver"],
        },
    )
    with TestClient(create_app(_oidc_test_settings())) as client:
        headers = {"Authorization": "Bearer test-token"}
        pending = client.post(
            "/api/tools/enterprise_task/execute",
            headers=headers,
            json={"input": {"action": "create", "title": "Approved tool task"}},
        )
        assert pending.status_code == 202, pending.text
        approved = client.post(
            f"/api/tools/executions/{pending.json()['id']}/approval",
            headers=headers,
            json={"decision": "approve"},
        )
        assert approved.status_code == 200, approved.text
        assert approved.json()["status"] == "success"
        assert approved.json()["output"]["task"]["title"] == "Approved tool task"


def test_configured_oidc_tenant_and_approver_claim_names_are_honored(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.security.oidc._decode_token",
        lambda _token, _settings: {
            "sub": "configured-approver",
            "organization": "tenant-custom",
            "groups": ["workflow-operator"],
        },
    )
    settings = Settings(
        auth_mode="oidc",
        oidc_issuer="https://identity.example.test/",
        oidc_audience="agent-platform",
        oidc_jwks_url="https://identity.example.test/jwks",
        oidc_tenant_claim="organization",
        oidc_roles_claim="groups",
        oidc_approver_role="workflow-operator",
        database_url="sqlite:///:memory:",
    )
    with TestClient(create_app(settings)) as client:
        headers = {"Authorization": "Bearer configured-claims"}
        pending = client.post(
            "/api/workflows/runs",
            headers=headers,
            json={
                "workflow_type": "task_planning_execution",
                "objective": "Approve with configured OIDC claim mappings",
                "task_title": "Configured claim task",
            },
        )
        assert pending.status_code == 202
        approved = client.post(
            f"/api/workflows/runs/{pending.json()['id']}/approval",
            headers=headers,
            json={"decision": "approve"},
        )
        assert approved.status_code == 200
        assert approved.json()["approved_by"] == "configured-approver"


def test_production_requires_explicit_cors_and_host_allowlists(monkeypatch) -> None:
    for name in tuple(os.environ):
        if name.upper().startswith("AGENT_"):
            monkeypatch.delenv(name)

    with pytest.raises(ValueError, match="AGENT_CORS_ORIGINS"):
        Settings(
            _env_file=None,
            environment="production",
            auth_mode="oidc",
            oidc_issuer="https://identity.example.test/",
            oidc_audience="agent-platform",
            oidc_jwks_url="https://identity.example.test/jwks",
            llm_provider="openai",
            openai_api_key="test-key",
            database_url="postgresql+psycopg://user:password@localhost/agent",
        )


def test_production_rejects_development_provider_database_and_hosts() -> None:
    with pytest.raises(ValueError, match="mock mode is development-only"):
        Settings(
            environment="production",
            auth_mode="oidc",
            oidc_issuer="https://identity.example.test/",
            oidc_audience="agent-platform",
            oidc_jwks_url="https://identity.example.test/jwks",
            cors_origins=["https://console.example.test"],
            allowed_hosts=["console.example.test"],
        )


def test_production_rejects_wildcard_origins_and_hosts_and_insecure_oidc() -> None:
    with pytest.raises(ValueError, match="Wildcard CORS"):
        Settings(
            environment="production",
            auth_mode="oidc",
            oidc_issuer="https://identity.example.test/",
            oidc_audience="agent-platform",
            oidc_jwks_url="https://identity.example.test/jwks",
            llm_provider="openai",
            openai_api_key="test-key",
            database_url="postgresql+psycopg://user:password@localhost/agent",
            cors_origins=["*"],
            allowed_hosts=["console.example.test"],
        )
    with pytest.raises(ValueError, match="trusted hosts"):
        Settings(
            environment="production",
            auth_mode="oidc",
            oidc_issuer="https://identity.example.test/",
            oidc_audience="agent-platform",
            oidc_jwks_url="https://identity.example.test/jwks",
            llm_provider="openai",
            openai_api_key="test-key",
            database_url="postgresql+psycopg://user:password@localhost/agent",
            cors_origins=["https://console.example.test"],
            allowed_hosts=["*"],
        )


def test_approved_retention_and_backup_defaults_are_exposed_without_claiming_enforcement() -> None:
    settings = Settings(database_url="sqlite:///:memory:")
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/settings")
    assert response.status_code == 200
    result = response.json()
    assert result["execution_retention_days"] == 90
    assert result["conversation_retention_days"] == 90
    assert result["memory_retention_days"] == 90
    assert result["backup_interval_hours"] == 24
    assert result["backup_retention_days"] == 30


def test_production_rejects_insecure_oidc_transport() -> None:
    with pytest.raises(ValueError, match="must use HTTPS"):
        Settings(
            environment="production",
            auth_mode="oidc",
            oidc_issuer="http://identity.example.test/",
            oidc_audience="agent-platform",
            oidc_jwks_url="https://identity.example.test/jwks",
            llm_provider="openai",
            openai_api_key="test-key",
            database_url="postgresql+psycopg://user:password@localhost/agent",
            cors_origins=["https://console.example.test"],
            allowed_hosts=["console.example.test"],
        )
    with pytest.raises(ValueError, match="PostgreSQL"):
        Settings(
            environment="production",
            auth_mode="oidc",
            oidc_issuer="https://identity.example.test/",
            oidc_audience="agent-platform",
            oidc_jwks_url="https://identity.example.test/jwks",
            llm_provider="openai",
            openai_api_key="test-key",
            cors_origins=["https://console.example.test"],
            allowed_hosts=["console.example.test"],
        )


def test_oidc_rejects_invalid_signature_issuer_audience_tenant_and_expiry(monkeypatch) -> None:
    valid_signer = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    invalid_signer = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = valid_signer.public_key()

    class TestJwksClient:
        def get_signing_key_from_jwt(self, _token):
            return type("SigningKey", (), {"key": public_key})()

    monkeypatch.setattr(oidc, "_jwks_client", lambda _url: TestJwksClient())
    settings = _oidc_test_settings()
    now = int(__import__("time").time())

    def token(
        *,
        signer=valid_signer,
        issuer="https://identity.example.test/",
        audience="agent-platform",
        tenant_id="tenant-a",
        expires=now + 300,
    ):
        claims = {
            "sub": "user-a",
            "iss": issuer,
            "aud": audience,
            "iat": now,
            "exp": expires,
        }
        if tenant_id is not None:
            claims["tenant_id"] = tenant_id
        return jwt.encode(claims, signer, algorithm="RS256")

    cases = [
        (token(signer=invalid_signer), 401, "invalid signature"),
        (token(issuer="https://wrong.example.test/"), 401, "wrong issuer"),
        (token(audience="another-api"), 401, "wrong audience"),
        (token(tenant_id=None), 403, "missing tenant"),
        (token(expires=now - 120), 401, "expired token"),
    ]
    with TestClient(create_app(settings)) as client:
        for signed_token, expected_status, _label in cases:
            response = client.get(
                "/api/workflows/runs",
                headers={"Authorization": f"Bearer {signed_token}"},
            )
            assert response.status_code == expected_status
