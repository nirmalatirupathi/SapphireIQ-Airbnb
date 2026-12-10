from urllib.parse import urlparse

import httpx

from app.core.config import Settings
from app.tools.external import ToolUnavailable, request_json
from app.tools.schemas import ResearchItem, WebResearchInput, WebResearchOutput


class WebResearchTool:
    def __init__(
        self,
        settings: Settings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._transport = transport

    @property
    def available(self) -> bool:
        return bool(
            self._settings.search_api_key
            and self._settings.search_api_key.get_secret_value()
        )

    async def execute(self, payload: WebResearchInput) -> WebResearchOutput:
        if not self.available:
            raise ToolUnavailable(
                "Web research is not configured. Set AGENT_SEARCH_API_KEY to enable it."
            )
        timeout = httpx.Timeout(self._settings.tool_timeout_seconds)
        async with httpx.AsyncClient(timeout=timeout, transport=self._transport) as client:
            response = await request_json(
                client,
                "POST",
                self._settings.search_api_url,
                json={
                    "api_key": self._settings.search_api_key.get_secret_value(),
                    "query": payload.query,
                    "max_results": payload.max_results,
                    "include_answer": True,
                },
            )
        raw_results = response.get("results", [])
        if not isinstance(raw_results, list):
            raise ToolUnavailable("The search provider returned an invalid result list.")
        results = []
        for item in raw_results[: payload.max_results]:
            if not isinstance(item, dict):
                continue
            url = item.get("url")
            title = item.get("title")
            content = item.get("content")
            if not all(isinstance(value, str) for value in (url, title, content)):
                continue
            title = title.strip()
            url = url.strip()
            content = content.strip()
            if not title or not content or not _is_http_url(url):
                continue
            score = item.get("score")
            results.append(
                ResearchItem(
                    title=title[:300],
                    url=url[:2000],
                    content=content[:4000],
                    score=score if isinstance(score, (int, float)) and not isinstance(score, bool) else None,
                )
            )
        answer = response.get("answer")
        if not results and not (isinstance(answer, str) and answer.strip()):
            raise ToolUnavailable("The search provider returned no usable research results.")
        return WebResearchOutput(
            query=payload.query,
            answer=answer.strip()[:4000] if isinstance(answer, str) and answer.strip() else None,
            results=results,
        )


def _is_http_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)
