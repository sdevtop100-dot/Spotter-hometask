"""Validated, cached access to the three fixed upstream services."""
import hashlib
import json
import math
from datetime import date
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.cache import cache
from django.http import JsonResponse
from django.views.decorators.http import require_POST

PROVIDERS = json.loads((Path(settings.BASE_DIR) / "providers.json").read_text(encoding="utf-8"))


def coordinates(value, minimum, maximum):
    if not isinstance(value, list) or not minimum <= len(value) <= maximum:
        raise ValueError(f"Supply between {minimum} and {maximum} map locations.")
    for point in value:
        if not isinstance(point, list) or len(point) != 2:
            raise ValueError("Each location must include latitude and longitude.")
        for number, limit in zip(point, (90, 180)):
            if type(number) not in (int, float) or not math.isfinite(number) or abs(number) > limit:
                raise ValueError("A map location is outside the valid coordinate range.")
    return value


def provider_url(service, data):
    if not isinstance(data, dict):
        raise ValueError("Supply a JSON object.")
    upstream = PROVIDERS[service]
    params = dict(upstream["fixed"])
    if service == "places":
        name = data.get("name")
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 120:
            raise ValueError("Enter a city name or postal code.")
        params["name"] = name.strip()
    elif service == "routes":
        points = coordinates(data.get("points"), 2, 3)
        params["locations"] = [{"lat": lat, "lon": lon} for lat, lon in points]
        if len(points) == 2 and not data.get("single"):
            params["alternates"] = 2
        params = {"json": json.dumps(params, separators=(",", ":"))}
    else:
        points = coordinates(data.get("points"), 1, 32)
        try:
            start, end = [date.fromisoformat(data[key]) for key in ("start", "end")]
        except (ValueError, KeyError, TypeError) as exc:
            raise ValueError("Supply valid forecast dates.") from exc
        if not 0 <= (end-start).days <= 15:
            raise ValueError("The forecast request must cover at most 16 days.")
        params.update(start_date=start.isoformat(), end_date=end.isoformat(),
                      latitude=",".join(str(round(p[0], 4)) for p in points),
                      longitude=",".join(str(round(p[1], 4)) for p in points))
    return upstream["url"] + "?" + urlencode(params)


@require_POST
def gateway(request, service):
    if service not in PROVIDERS:
        return JsonResponse({"error": "Unknown service."}, status=404)
    if request.content_type != "application/json":
        return JsonResponse({"error": "Send an application/json request."}, status=415)
    try:
        url = provider_url(service, json.loads(request.body))
    except (ValueError, UnicodeDecodeError) as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    key = hashlib.sha256(url.encode()).hexdigest()
    result = cache.get(key)
    if result is None:
        try:
            headers = {"User-Agent": "Haulcast/1.0 (truck weather planner)", "Accept": "application/json"}
            if service == "routes":
                body = parse_qs(urlsplit(url).query)["json"][0].encode()
                req = Request(PROVIDERS[service]["url"], data=body, headers={**headers, "Content-Type": "application/json"})
            else:
                req = Request(url, headers=headers)
            with urlopen(req, timeout=30) as resp:
                content = resp.read(12_000_001)
            if len(content) > 12_000_000:
                raise ValueError("Provider response exceeded size limit.")
            result = json.loads(content)
        except HTTPError as exc:
            if service == "routes" and exc.code in (400, 404):
                return JsonResponse({"error": "No truck route was found between these locations."}, status=422)
            message = "Provider request limit reached. Try again shortly." if exc.code == 429 else "The provider could not complete this request."
            return JsonResponse({"error": message}, status=429 if exc.code == 429 else 502)
        except (URLError, TimeoutError, ValueError, OSError):
            return JsonResponse({"error": "The data provider is unavailable. Try again shortly."}, status=503)
        cache.set(key, result, PROVIDERS[service]["ttl"])
    return JsonResponse(result, safe=False, json_dumps_params={"separators": (",", ":")})
