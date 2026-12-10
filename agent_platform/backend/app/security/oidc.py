import asyncio
import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from fastapi import HTTPException, Request, status

from app.core.config import Settings
from app.security.tenancy import reset_current_tenant, set_current_tenant

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Principal:
    subject: str
    tenant_id: str
    claims: dict[str, Any]


@lru_cache(maxsize=8)
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=300)


def _decode_token(token: str, settings: Settings) -> dict[str, Any]:
    if not settings.oidc_issuer or not settings.oidc_audience or not settings.oidc_jwks_url:
        raise ValueError("OIDC issuer, audience, and JWKS URL must be configured.")
    signing_key = _jwks_client(settings.oidc_jwks_url).get_signing_key_from_jwt(token)
    claims = jwt.decode(
        token,
        signing_key.key,
        algorithms=["RS256", "RS384", "RS512", "ES256", "ES384"],
        audience=settings.oidc_audience,
        issuer=settings.oidc_issuer,
        options={"require": ["exp", "iat", "sub"]},
        leeway=30,
    )
    return claims


async def authenticate_request(request: Request, settings: Settings) -> Principal:
    authorization = request.headers.get("authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A valid bearer access token is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        claims = await asyncio.to_thread(_decode_token, token, settings)
    except (jwt.PyJWTError, OSError, ValueError) as exc:
        logger.info("OIDC access-token validation failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The access token is invalid or could not be verified.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    subject = claims.get("sub")
    tenant_id = claims.get(settings.oidc_tenant_claim)
    if not isinstance(subject, str) or not subject:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The access token has no subject.",
        )
    if not isinstance(tenant_id, str) or not tenant_id.strip():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The access token has no valid tenant claim.",
        )
    return Principal(subject=subject, tenant_id=tenant_id, claims=claims)


def require_approver(request: Request, settings: Settings) -> None:
    if settings.auth_mode != "oidc":
        return
    principal: Principal = request.state.principal
    role_claim = principal.claims.get(settings.oidc_roles_claim)
    if isinstance(role_claim, str):
        roles = {role_claim}
    elif isinstance(role_claim, list) and all(
        isinstance(role, str) for role in role_claim
    ):
        roles = set(role_claim)
    else:
        roles = set()
    if settings.oidc_approver_role not in roles:
        logger.warning(
            "Approval denied for subject %s in tenant %s: required role is missing",
            principal.subject,
            principal.tenant_id,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="An authorized approver role is required.",
        )


async def tenant_auth_middleware(request: Request, call_next, settings: Settings):
    if not request.url.path.startswith("/api") or request.url.path in {
        "/api/health",
        "/api/health/ready",
    }:
        return await call_next(request)

    if settings.auth_mode == "oidc":
        principal = await authenticate_request(request, settings)
        tenant_id = principal.tenant_id
        request.state.principal = principal
    else:
        tenant_id = "local"
        request.state.principal = Principal(
            subject="local-development", tenant_id=tenant_id, claims={}
        )

    token = set_current_tenant(tenant_id)
    try:
        return await call_next(request)
    finally:
        reset_current_tenant(token)
