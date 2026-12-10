from contextvars import ContextVar, Token


_current_tenant: ContextVar[str] = ContextVar("current_tenant", default="local")


def current_tenant_id() -> str:
    return _current_tenant.get()


def set_current_tenant(tenant_id: str) -> Token[str]:
    return _current_tenant.set(tenant_id)


def reset_current_tenant(token: Token[str]) -> None:
    _current_tenant.reset(token)


class TenantScoped:
    tenant_id: str
