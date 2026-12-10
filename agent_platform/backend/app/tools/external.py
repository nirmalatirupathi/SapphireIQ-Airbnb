import asyncio
from collections.abc import Mapping
from typing import Any

import httpx


class ToolUnavailable(RuntimeError):
    """Raised when an external integration is not configured or reachable."""


class RetryableToolError(ToolUnavailable):
    """Raised for transient failures that the execution engine may retry."""


async def request_json(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    *,
    params: Mapping[str, str] | None = None,
    json: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    try:
        response = await client.request(method, url, params=params, json=json)
        if response.status_code >= 500:
            raise RetryableToolError("The external provider is temporarily unavailable.")
        response.raise_for_status()
        payload = response.json()
    except RetryableToolError:
        raise
    except (httpx.TimeoutException, httpx.NetworkError):
        raise RetryableToolError("The external provider is temporarily unavailable.") from None
    except httpx.HTTPStatusError:
        raise ToolUnavailable(
            "The external provider rejected the request or is unavailable."
        ) from None
    except (ValueError, httpx.DecodingError):
        raise ToolUnavailable("The external provider returned invalid data.") from None
    if not isinstance(payload, dict):
        raise ToolUnavailable("The external provider returned an invalid response.")
    return payload
