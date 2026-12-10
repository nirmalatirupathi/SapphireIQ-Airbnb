from collections.abc import Sequence

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import BaseMessage, HumanMessage

from app.core.config import Settings
from app.main import create_app
from app.services.llm import MockLLMProvider, OpenAIProvider, ProviderError


class RecordingProvider:
    name = "mock"

    def __init__(self) -> None:
        self.messages: Sequence[BaseMessage] = ()

    async def generate(self, messages: Sequence[BaseMessage]) -> str:
        self.messages = messages
        last_user_message = next(
            item.content for item in reversed(messages) if isinstance(item, HumanMessage)
        )
        return f"Test agent response to: {last_user_message}"


def client_for(provider: RecordingProvider) -> TestClient:
    return TestClient(
        create_app(Settings(database_url="sqlite:///:memory:"), provider)
    )


def test_health_endpoint_reports_mock_provider() -> None:
    with client_for(RecordingProvider()) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "AI Agent Coordination & Decision Engine",
        "provider": "mock",
        "agent_name": "Agent Coordination System",
        "agent_count": 4,
    }


def test_chat_returns_agent_response_and_uses_history() -> None:
    provider = RecordingProvider()
    with client_for(provider) as client:
        response = client.post(
            "/api/chat",
            json={
                "message": "Help me refine the plan.",
                "history": [{"role": "user", "content": "I want to launch a product."}],
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body["reply"] == "Test agent response to: Help me refine the plan."
    assert body["agent_name"] == "Decision Agent"
    assert body["provider"] == "mock"
    assert body["tool_executions"] == []
    assert body["workflow_status"] == "completed"
    assert [item["agent_id"] for item in body["agent_results"]] == [
        "planning",
        "research",
        "analysis",
        "decision",
    ]
    assert any(
        isinstance(item, HumanMessage) and item.content == "I want to launch a product."
        for item in provider.messages
    )


def test_mock_provider_works_without_an_api_key() -> None:
    settings = Settings(llm_provider="mock", openai_api_key=None)
    with TestClient(create_app(settings, MockLLMProvider())) as client:
        response = client.post("/api/chat", json={"message": "Help me plan a launch"})

    assert response.status_code == 200
    assert response.json()["provider"] == "mock"
    assert response.json()["reply"].startswith("[Mock response]")


def test_openai_provider_requires_a_configured_api_key() -> None:
    settings = Settings(llm_provider="openai", openai_api_key=None)

    with pytest.raises(ValueError, match="AGENT_OPENAI_API_KEY is required"):
        OpenAIProvider(settings)


def test_chat_rejects_blank_message() -> None:
    with client_for(RecordingProvider()) as client:
        response = client.post("/api/chat", json={"message": "  "})

    assert response.status_code == 422


class FailingProvider:
    name = "mock"

    async def generate(self, messages: Sequence[BaseMessage]) -> str:
        raise ProviderError("The configured provider is unavailable.")


def test_provider_failure_returns_clear_gateway_error() -> None:
    settings = Settings(database_url="sqlite:///:memory:")
    with TestClient(create_app(settings, FailingProvider())) as client:
        response = client.post("/api/chat", json={"message": "Hello"})

    assert response.status_code == 502
    assert response.json()["detail"] == "The configured provider is unavailable."
