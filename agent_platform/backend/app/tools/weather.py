from typing import TypedDict

import httpx

from app.core.config import Settings
from app.tools.external import ToolUnavailable, request_json
from app.tools.schemas import WeatherInput, WeatherOutput


class _GeoPlace(TypedDict):
    location: str
    latitude: float
    longitude: float


WMO_WEATHER_CODES: dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow fall",
    73: "Moderate snow fall",
    75: "Heavy snow fall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}

_CURRENT_FIELDS = ",".join(
    (
        "temperature_2m",
        "apparent_temperature",
        "relative_humidity_2m",
        "weather_code",
        "wind_speed_10m",
    )
)


class WeatherTool:
    def __init__(
        self,
        settings: Settings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._transport = transport

    @property
    def available(self) -> bool:
        return True

    async def execute(self, payload: WeatherInput) -> WeatherOutput:
        timeout = httpx.Timeout(self._settings.tool_timeout_seconds)
        async with httpx.AsyncClient(timeout=timeout, transport=self._transport) as client:
            place = await self._geocode(client, payload.location)
            current = await self._forecast(client, place["latitude"], place["longitude"])
        return WeatherOutput(
            location=place["location"],
            condition=_condition_text(current.get("weather_code")),
            temperature_c=_require_number(current.get("temperature_2m")),
            feels_like_c=_require_number(current.get("apparent_temperature")),
            humidity=_require_humidity(current.get("relative_humidity_2m")),
            wind_kph=_require_number(current.get("wind_speed_10m")),
        )

    async def _geocode(self, client: httpx.AsyncClient, location: str) -> _GeoPlace:
        response = await request_json(
            client,
            "GET",
            self._settings.weather_geocoding_url,
            params={"name": location.strip(), "count": "5", "language": "en"},
        )
        raw_results = response.get("results")
        if raw_results is None or raw_results == []:
            raise ToolUnavailable(
                f"Unknown location '{location.strip()}'. Provide a recognized city or place name."
            )
        if not isinstance(raw_results, list):
            raise ToolUnavailable("The weather provider returned invalid geocoding data.")
        for item in raw_results:
            parsed = _parse_geocoding_result(item)
            if parsed is not None:
                return parsed
        raise ToolUnavailable("The weather provider returned invalid geocoding data.")

    async def _forecast(
        self, client: httpx.AsyncClient, latitude: float, longitude: float
    ) -> dict[str, object]:
        response = await request_json(
            client,
            "GET",
            self._settings.weather_forecast_url,
            params={
                "latitude": str(latitude),
                "longitude": str(longitude),
                "current": _CURRENT_FIELDS,
                "temperature_unit": "celsius",
                "wind_speed_unit": "kmh",
            },
        )
        current = response.get("current")
        if not isinstance(current, dict):
            raise ToolUnavailable("The weather provider returned invalid weather data.")
        return current


def _parse_geocoding_result(item: object) -> _GeoPlace | None:
    if not isinstance(item, dict):
        return None
    name = item.get("name")
    latitude = item.get("latitude")
    longitude = item.get("longitude")
    if not isinstance(name, str) or not name.strip():
        return None
    if not _is_number(latitude) or not _is_number(longitude):
        return None
    country = item.get("country")
    country_label = country.strip() if isinstance(country, str) else ""
    location = f"{name.strip()}, {country_label}".strip(", ")
    return {
        "location": location,
        "latitude": float(latitude),
        "longitude": float(longitude),
    }


def _condition_text(code: object) -> str:
    if not _is_number(code):
        raise ToolUnavailable("The weather provider returned invalid weather data.")
    weather_code = int(code)
    return WMO_WEATHER_CODES.get(weather_code, f"Unknown weather (code {weather_code})")


def _require_number(value: object) -> float:
    if not _is_number(value):
        raise ToolUnavailable("The weather provider returned invalid weather data.")
    return float(value)


def _require_humidity(value: object) -> int:
    return int(round(_require_number(value)))


def _is_number(value: object) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)
