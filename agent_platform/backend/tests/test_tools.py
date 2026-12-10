import asyncio
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage

from app.agents.tool_selection import select_tool
from app.core.config import Settings
from app.main import create_app
from app.services.llm import MockLLMProvider
from app.tools.calculator import calculate, evaluate_expression
from app.tools.external import RetryableToolError, ToolUnavailable
from app.tools.schemas import CalculatorInput, WeatherInput, WebResearchInput
from app.tools.weather import WeatherTool
from app.tools.web_research import WebResearchTool


def create_client(
    *,
    settings: Settings | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> TestClient:
    configured = settings or Settings(database_url="sqlite:///:memory:")
    return TestClient(
        create_app(configured, MockLLMProvider(), tool_transport=transport)
    )


def test_calculator_returns_validated_structured_result() -> None:
    result = calculate(CalculatorInput(expression="sqrt(81) + 2 ** 3"))

    assert result.result == 17
    assert result.formatted_result == "17"
    assert result.expression == "sqrt(81) + 2 ** 3"


@pytest.mark.parametrize(
    "expression",
    [
        "__import__('os').system('whoami')",
        "open('secret.txt').read()",
        "1 / 0",
        "2 ** 101",
        "x + 1",
    ],
)
def test_calculator_rejects_unsafe_or_invalid_expressions(expression: str) -> None:
    with pytest.raises((ValueError, ArithmeticError)):
        evaluate_expression(expression)


def test_web_research_reports_missing_key_without_leaking_credentials() -> None:
    tool = WebResearchTool(Settings(search_api_key=None))

    assert not tool.available
    with pytest.raises(ToolUnavailable, match="AGENT_SEARCH_API_KEY"):
        asyncio.run(tool.execute(WebResearchInput(query="market research")))


def test_web_research_returns_structured_search_results() -> None:
    def search(request: httpx.Request) -> httpx.Response:
        assert request.headers["content-type"] == "application/json"
        assert b"test-key" in request.content
        return httpx.Response(
            200,
            json={
                "answer": "A concise summary",
                "results": [
                    {
                        "title": "Result one",
                        "url": "https://example.com/one",
                        "content": "Relevant facts",
                        "score": 0.9,
                    },
                    {
                        "title": "Result two",
                        "url": "https://example.com/two",
                        "content": "More facts",
                        "score": 0.4,
                    },
                ],
            },
        )

    settings = Settings(
        search_api_key="test-key",
        search_api_url="https://search.test/query",
        tool_timeout_seconds=3,
    )
    tool = WebResearchTool(settings, httpx.MockTransport(search))

    result = asyncio.run(tool.execute(WebResearchInput(query="business trends")))

    assert result.query == "business trends"
    assert result.answer == "A concise summary"
    assert [item.title for item in result.results] == ["Result one", "Result two"]
    assert "test-key" not in result.model_dump_json()


def test_web_research_allows_results_without_an_answer() -> None:
    def search(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "results": [
                    {
                        "title": "Result",
                        "url": "https://example.com",
                        "content": "Facts",
                    }
                ]
            },
        )

    tool = WebResearchTool(
        Settings(search_api_key="test-key", search_api_url="https://search.test/query"),
        httpx.MockTransport(search),
    )

    result = asyncio.run(tool.execute(WebResearchInput(query="business trends")))

    assert result.answer is None
    assert result.results[0].url == "https://example.com"


@pytest.mark.parametrize(
    "payload",
    [
        {"results": "not-a-list"},
        {"results": [{"title": "Missing url", "content": "Facts"}]},
        {"results": [{"title": "", "url": "https://example.com", "content": "Facts"}]},
        {"answer": "   ", "results": []},
        {},
    ],
)
def test_web_research_rejects_empty_or_invalid_result_data(payload: dict[str, Any]) -> None:
    def search(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload)

    tool = WebResearchTool(
        Settings(search_api_key="test-key", search_api_url="https://search.test/query"),
        httpx.MockTransport(search),
    )

    with pytest.raises(ToolUnavailable, match="search provider"):
        asyncio.run(tool.execute(WebResearchInput(query="business trends")))


def test_web_research_maps_provider_http_failure() -> None:
    def search(_: httpx.Request) -> httpx.Response:
        return httpx.Response(401)

    tool = WebResearchTool(
        Settings(search_api_key="test-key", search_api_url="https://search.test/query"),
        httpx.MockTransport(search),
    )

    with pytest.raises(ToolUnavailable, match="rejected the request"):
        asyncio.run(tool.execute(WebResearchInput(query="business trends")))


def test_web_research_maps_retryable_provider_failure() -> None:
    def search(_: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    tool = WebResearchTool(
        Settings(search_api_key="test-key", search_api_url="https://search.test/query"),
        httpx.MockTransport(search),
    )

    with pytest.raises(RetryableToolError, match="temporarily unavailable"):
        asyncio.run(tool.execute(WebResearchInput(query="business trends")))


def test_execution_engine_retries_transient_search_errors() -> None:
    calls = 0

    def search(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(503)
        return httpx.Response(
            200,
            json={
                "results": [
                    {"title": "Result", "url": "https://example.com", "content": "Facts"}
                ]
            },
        )

    settings = Settings(
        database_url="sqlite:///:memory:",
        search_api_key="test-key",
        search_api_url="https://search.test/query",
    )
    with create_client(settings=settings, transport=httpx.MockTransport(search)) as client:
        result = client.post(
            "/api/tools/web_research/execute",
            json={"input": {"query": "business trends"}},
        )

    assert calls == 2
    assert result.status_code == 200
    assert result.json()["status"] == "success"
    assert result.json()["attempts"] == 2


def test_execution_engine_stops_after_retry_limit_for_external_errors() -> None:
    calls = 0

    def failing_search(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(503)

    settings = Settings(
        database_url="sqlite:///:memory:",
        search_api_key="test-key",
        search_api_url="https://search.test/query",
    )
    with create_client(
        settings=settings,
        transport=httpx.MockTransport(failing_search),
    ) as client:
        response = client.post(
            "/api/tools/web_research/execute",
            json={"input": {"query": "business trends"}},
        )

    assert calls == 3
    assert response.json()["status"] == "unavailable"
    assert response.json()["attempts"] == 3


def _open_meteo_settings(**overrides: Any) -> Settings:
    values = {
        "weather_api_key": None,
        "weather_geocoding_url": "https://geo.test/search",
        "weather_forecast_url": "https://forecast.test/forecast",
        "tool_timeout_seconds": 3,
    }
    values.update(overrides)
    return Settings(**values)


def _open_meteo_transport(
    *,
    geocode: dict[str, Any] | int | BaseException | None = None,
    forecast: dict[str, Any] | int | BaseException | None = None,
) -> httpx.MockTransport:
    if geocode is None:
        geocode = {
            "results": [
                {
                    "name": "London",
                    "country": "United Kingdom",
                    "latitude": 51.51,
                    "longitude": -0.13,
                },
                {
                    "name": "London",
                    "country": "Canada",
                    "latitude": 42.98,
                    "longitude": -81.25,
                },
            ]
        }
    if forecast is None:
        forecast = {
            "current": {
                "temperature_2m": 14.5,
                "apparent_temperature": 13.0,
                "relative_humidity_2m": 70,
                "weather_code": 3,
                "wind_speed_10m": 8.2,
            }
        }

    def weather(request: httpx.Request) -> httpx.Response:
        host = request.url.host
        payload = geocode if host == "geo.test" else forecast
        if isinstance(payload, Exception):
            raise payload
        if isinstance(payload, int):
            return httpx.Response(payload)
        if host == "forecast.test":
            assert request.url.params["current"] == (
                "temperature_2m,apparent_temperature,relative_humidity_2m,"
                "weather_code,wind_speed_10m"
            )
            assert request.url.params["temperature_unit"] == "celsius"
            assert request.url.params["wind_speed_unit"] == "kmh"
        return httpx.Response(200, json=payload)

    return httpx.MockTransport(weather)


def test_weather_is_available_without_an_api_key() -> None:
    tool = WeatherTool(_open_meteo_settings(), _open_meteo_transport())

    assert tool.available
    output = asyncio.run(tool.execute(WeatherInput(location="London")))
    assert output.location == "London, United Kingdom"


def test_weather_returns_validated_open_meteo_data() -> None:
    tool = WeatherTool(_open_meteo_settings(), _open_meteo_transport())

    result = asyncio.run(tool.execute(WeatherInput(location="London")))

    assert result.location == "London, United Kingdom"
    assert result.condition == "Overcast"
    assert result.temperature_c == 14.5
    assert result.feels_like_c == 13.0
    assert result.humidity == 70
    assert result.wind_kph == 8.2


def test_weather_maps_wmo_condition_codes() -> None:
    tool = WeatherTool(
        _open_meteo_settings(),
        _open_meteo_transport(
            forecast={
                "current": {
                    "temperature_2m": 1.0,
                    "apparent_temperature": -2.0,
                    "relative_humidity_2m": 90,
                    "weather_code": 95,
                    "wind_speed_10m": 20.5,
                }
            }
        ),
    )

    result = asyncio.run(tool.execute(WeatherInput(location="London")))

    assert result.condition == "Thunderstorm"
    assert result.feels_like_c == -2.0


def test_weather_unknown_location() -> None:
    tool = WeatherTool(_open_meteo_settings(), _open_meteo_transport(geocode={"results": []}))

    with pytest.raises(ToolUnavailable, match="Unknown location"):
        asyncio.run(tool.execute(WeatherInput(location="NotARealPlace")))


def test_weather_malformed_geocoding_response() -> None:
    tool = WeatherTool(
        _open_meteo_settings(),
        _open_meteo_transport(geocode={"results": "not-a-list"}),
    )

    with pytest.raises(ToolUnavailable, match="invalid geocoding"):
        asyncio.run(tool.execute(WeatherInput(location="London")))


def test_weather_malformed_forecast_response() -> None:
    tool = WeatherTool(
        _open_meteo_settings(),
        _open_meteo_transport(forecast={"current": ["not-an-object"]}),
    )

    with pytest.raises(ToolUnavailable, match="invalid weather data"):
        asyncio.run(tool.execute(WeatherInput(location="London")))


def test_weather_http_failure() -> None:
    tool = WeatherTool(_open_meteo_settings(), _open_meteo_transport(geocode=403))

    with pytest.raises(ToolUnavailable, match="rejected the request"):
        asyncio.run(tool.execute(WeatherInput(location="London")))


def test_weather_timeout_and_network_failure() -> None:
    timeout_tool = WeatherTool(
        _open_meteo_settings(),
        _open_meteo_transport(geocode=httpx.TimeoutException("timed out")),
    )
    network_tool = WeatherTool(
        _open_meteo_settings(),
        _open_meteo_transport(geocode=httpx.ConnectError("offline")),
    )

    with pytest.raises(RetryableToolError, match="temporarily unavailable"):
        asyncio.run(timeout_tool.execute(WeatherInput(location="London")))
    with pytest.raises(RetryableToolError, match="temporarily unavailable"):
        asyncio.run(network_tool.execute(WeatherInput(location="London")))


@pytest.mark.parametrize(
    ("message", "tool", "expected"),
    [
        ("Calculate 12 * (4 + 2)", "calculator", {"expression": "12 * (4 + 2)"}),
        ("What is 4 + 5?", "calculator", {"expression": "4 + 5"}),
        (
            "Search the web for market trends",
            "web_research",
            {"query": "market trends"},
        ),
        ("Weather in London", "weather", {"location": "London"}),
        (
            "Create a task called Prepare launch",
            "enterprise_task",
            {"action": "create", "title": "Prepare launch"},
        ),
        ("List all open tasks", "database_query", {"action": "list", "status": "open"}),
    ],
)
def test_intelligent_tool_selection(
    message: str, tool: str, expected: dict[str, Any]
) -> None:
    selected = select_tool(message)

    assert selected is not None
    assert selected.tool_name == tool
    assert selected.inputs == expected


def test_general_chat_does_not_select_tools() -> None:
    assert select_tool("Help me think through the launch plan.") is None


def test_tools_endpoint_lists_all_tools_and_external_availability() -> None:
    with create_client() as client:
        response = client.get("/api/tools")

    assert response.status_code == 200
    tools = {item["name"]: item for item in response.json()}
    assert set(tools) == {
        "calculator",
        "web_research",
        "database_query",
        "weather",
        "enterprise_task",
    }
    assert tools["calculator"]["status"] == "available"
    assert tools["database_query"]["status"] == "available"
    assert tools["enterprise_task"]["status"] == "available"
    assert tools["web_research"]["status"] == "unavailable"
    assert tools["web_research"]["status_message"] == (
        "Configure AGENT_SEARCH_API_KEY to enable web research."
    )
    assert tools["weather"]["status"] == "available"
    assert tools["weather"]["status_message"] is None
    assert "Tavily" in tools["web_research"]["description"]
    assert "Open-Meteo" in tools["weather"]["description"]


def test_tools_endpoint_marks_web_research_available_when_search_key_is_set() -> None:
    settings = Settings(database_url="sqlite:///:memory:", search_api_key="live-search-key")
    with create_client(settings=settings) as client:
        tools = {item["name"]: item for item in client.get("/api/tools").json()}

    assert tools["web_research"]["status"] == "available"
    assert tools["weather"]["status"] == "available"


def test_tool_execution_validation_blocks_extra_sql_input() -> None:
    with create_client() as client:
        response = client.post(
            "/api/tools/database_query/execute",
            json={"input": {"resource": "tasks", "query": "DROP TABLE business_tasks"}},
        )

    assert response.status_code == 422


def test_unknown_tool_returns_not_found() -> None:
    with create_client() as client:
        response = client.post("/api/tools/run_shell/execute", json={"input": {}})

    assert response.status_code == 404


def test_calculator_execution_and_history_are_persisted() -> None:
    with create_client() as client:
        execution = client.post(
            "/api/tools/calculator/execute",
            json={"input": {"expression": "(2 + 3) * 4"}},
        )
        history = client.get("/api/tools/executions")

    assert execution.status_code == 200
    assert execution.json()["output"]["result"] == 20
    assert execution.json()["status"] == "success"
    assert execution.json()["duration_ms"] >= 0
    assert history.status_code == 200
    assert history.json()[0]["id"] == execution.json()["id"]


def test_execution_history_survives_app_recreation(tmp_path: Path) -> None:
    database_path = tmp_path / "persistent-tools.db"
    settings = Settings(database_url=f"sqlite:///{database_path.as_posix()}")
    with create_client(settings=settings) as client:
        execution = client.post(
            "/api/tools/calculator/execute",
            json={"input": {"expression": "9 * 9"}},
        )
    with create_client(settings=settings) as restarted_client:
        history = restarted_client.get("/api/tools/executions")

    assert history.status_code == 200
    assert history.json()[0]["id"] == execution.json()["id"]
    assert history.json()[0]["output"]["result"] == 81


def test_enterprise_tasks_create_retrieve_update_and_query() -> None:
    with create_client() as client:
        pending = client.post(
            "/api/tools/enterprise_task/execute",
            json={"input": {"action": "create", "title": "Prepare release"}},
        )
        assert pending.status_code == 202
        assert pending.json()["status"] == "pending_approval"
        created = client.post(
            f"/api/tools/executions/{pending.json()['id']}/approval",
            json={"decision": "approve"},
        )
        assert created.status_code == 200
        task = created.json()["output"]["task"]
        task_id = task["id"]
        retrieved = client.post(
            "/api/tools/enterprise_task/execute",
            json={"input": {"action": "get", "task_id": task_id}},
        )
        pending_update = client.post(
            "/api/tools/enterprise_task/execute",
            json={
                "input": {
                    "action": "update",
                    "task_id": task_id,
                    "status": "completed",
                }
            },
        )
        assert pending_update.status_code == 202
        assert pending_update.json()["status"] == "pending_approval"
        still_open = client.post(
            "/api/tools/enterprise_task/execute",
            json={"input": {"action": "get", "task_id": task_id}},
        )
        assert still_open.json()["output"]["task"]["status"] == "open"
        updated = client.post(
            f"/api/tools/executions/{pending_update.json()['id']}/approval",
            json={"decision": "approve"},
        )
        listed = client.post(
            "/api/tools/database_query/execute",
            json={"input": {"resource": "tasks", "status": "completed"}},
        )
        counted = client.post(
            "/api/tools/database_query/execute",
            json={
                "input": {
                    "resource": "tasks",
                    "action": "count",
                    "status": "completed",
                }
            },
        )

    assert created.json()["status"] == "success"
    assert retrieved.json()["output"]["task"]["title"] == "Prepare release"
    assert updated.json()["output"]["task"]["status"] == "completed"
    assert listed.json()["output"]["count"] == 1
    assert listed.json()["output"]["records"][0]["id"] == task_id
    assert counted.json()["output"]["count"] == 1
    assert counted.json()["output"]["records"] == []


def test_tool_invalid_input_is_a_graceful_validation_response() -> None:
    with create_client() as client:
        response = client.post(
            "/api/tools/calculator/execute",
            json={"input": {"expression": ""}},
        )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("tool_name", "payload"),
    [
        ("calculator", {"expression": ""}),
        ("web_research", {"query": "x", "max_results": 100}),
        ("database_query", {"resource": "users", "action": "list"}),
        ("weather", {"location": ""}),
        ("enterprise_task", {"action": "create"}),
    ],
)
def test_each_tool_rejects_invalid_input(tool_name: str, payload: dict[str, Any]) -> None:
    with create_client() as client:
        response = client.post(
            f"/api/tools/{tool_name}/execute",
            json={"input": payload},
        )

    assert response.status_code == 422


def test_unavailable_external_tool_execution_is_logged() -> None:
    with create_client() as client:
        response = client.post(
            "/api/tools/web_research/execute",
            json={"input": {"query": "market research"}},
        )
        history = client.get("/api/tools/executions")

    assert response.status_code == 200
    assert response.json()["status"] == "unavailable"
    assert "AGENT_SEARCH_API_KEY" in response.json()["error"]
    assert "test-key" not in str(response.json())
    assert history.json()[0]["status"] == "unavailable"


def test_weather_execution_and_history_remain_compatible() -> None:
    settings = Settings(
        database_url="sqlite:///:memory:",
        weather_geocoding_url="https://geo.test/search",
        weather_forecast_url="https://forecast.test/forecast",
    )
    with create_client(settings=settings, transport=_open_meteo_transport()) as client:
        response = client.post(
            "/api/tools/weather/execute",
            json={"input": {"location": "London"}},
        )
        history = client.get("/api/tools/executions")

    body = response.json()
    assert response.status_code == 200
    assert body["status"] == "success"
    assert body["output"]["condition"] == "Overcast"
    assert body["output"]["temperature_c"] == 14.5
    assert history.json()[0]["id"] == body["id"]
    assert history.json()[0]["output"]["humidity"] == 70


def test_unexpected_tool_exceptions_are_hidden_and_logged(caplog: pytest.LogCaptureFixture) -> None:
    with create_client() as client:
        registry = client.app.state.tool_registry
        description, input_model, output_model, _, retryable = registry._definitions["calculator"]

        async def fail(_: Any) -> Any:
            raise RuntimeError("sensitive internal exception")

        registry._definitions["calculator"] = (
            description,
            input_model,
            output_model,
            fail,
            retryable,
        )
        response = client.post(
            "/api/tools/calculator/execute",
            json={"input": {"expression": "1 + 1"}},
        )

    assert response.status_code == 200
    assert response.json()["status"] == "failed"
    assert "sensitive internal exception" not in response.json()["error"]
    assert "Tool calculator execution failed" in caplog.text


def test_tool_timeout_is_reported_and_recorded() -> None:
    settings = Settings(database_url="sqlite:///:memory:", tool_timeout_seconds=0.01)
    with create_client(settings=settings) as client:
        registry = client.app.state.tool_registry
        description, input_model, output_model, _, retryable = registry._definitions["calculator"]

        async def slow(_: Any) -> Any:
            await asyncio.sleep(0.05)
            return calculate(CalculatorInput(expression="1 + 1"))

        registry._definitions["calculator"] = (
            description,
            input_model,
            output_model,
            slow,
            retryable,
        )
        response = client.post(
            "/api/tools/calculator/execute",
            json={"input": {"expression": "1 + 1"}},
        )

    assert response.status_code == 200
    assert response.json()["status"] == "failed"
    assert "timeout" in response.json()["error"]
    assert response.json()["duration_ms"] >= 10
    assert response.json()["attempts"] == 1


def test_invalid_tool_output_is_rejected_and_not_returned(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with create_client() as client:
        registry = client.app.state.tool_registry
        description, input_model, output_model, _, retryable = registry._definitions["calculator"]

        async def invalid_output(_: Any) -> Any:
            return {"not_a_calculator_result": True}

        registry._definitions["calculator"] = (
            description,
            input_model,
            output_model,
            invalid_output,
            retryable,
        )
        response = client.post(
            "/api/tools/calculator/execute",
            json={"input": {"expression": "2 + 2"}},
        )

    assert response.status_code == 200
    assert response.json()["status"] == "failed"
    assert response.json()["output"] is None
    assert "Tool calculator output failed schema validation" in caplog.text
    assert "Tool returned output that did not match its schema." == response.json()["error"]


def test_chat_executes_calculator_and_includes_result() -> None:
    with create_client() as client:
        response = client.post("/api/chat", json={"message": "Calculate 6 * 7"})

    assert response.status_code == 200
    body = response.json()
    assert len(body["tool_executions"]) == 1
    assert body["tool_executions"][0]["output"]["result"] == 42
    assert "Calculator result: 42" in body["reply"]
    assert "tool_name" not in body["reply"]


def test_chat_preserves_milestone_one_response_for_general_questions() -> None:
    with create_client() as client:
        response = client.post(
            "/api/chat", json={"message": "Help me think through a launch"}
        )

    assert response.status_code == 200
    body = response.json()
    assert body["reply"].startswith("[Mock response]")
    assert body["agent_name"] == "Decision Agent"
    assert body["provider"] == "mock"
    assert body["tool_executions"] == []


def test_unavailable_tool_failure_is_included_in_chat_activity() -> None:
    with create_client() as client:
        response = client.post("/api/chat", json={"message": "Search the web for market trends"})

    assert response.status_code == 200
    body = response.json()
    assert body["tool_executions"][0]["status"] == "unavailable"
    assert "AGENT_SEARCH_API_KEY" in body["reply"]


class NoToolProvider:
    name = "mock"

    async def generate(self, messages: Sequence[BaseMessage]) -> str:
        assert any(
            isinstance(message, SystemMessage)
            and "Verified tool execution results" in message.content
            for message in messages
        )
        return "The tool returned a result."


def test_chat_response_validation_and_tool_call_context() -> None:
    settings = Settings(database_url="sqlite:///:memory:")
    with TestClient(create_app(settings, NoToolProvider())) as client:
        response = client.post("/api/chat", json={"message": "Calculate 1 + 1"})

    assert response.status_code == 200
    assert response.json()["reply"] == "The tool returned a result."
