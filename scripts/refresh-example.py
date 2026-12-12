"""Refresh the truck paths and public-domain USGS base for the Denver example."""
import json
import math
import sys
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

OUT = Path(__file__).resolve().parents[1] / "public" / "example"
OUT.mkdir(parents=True, exist_ok=True)
DENVER = [39.7392, -104.9903]
SALT_LAKE = [40.7608, -111.8910]
CORRIDORS = [
    ("I-80", "Northern corridor", [41.7911, -107.2387]),
    ("US-40", "Central corridor", [40.4555, -109.5287]),
    ("I-70", "Southern corridor", [39.0714, -108.5513]),
]


def fetch(url, params, timeout=60, post=False):
    headers = {"User-Agent": "Haulcast/1.0 (corridor sample)", "Content-Type": "application/json"}
    req = (Request(url, data=json.dumps(params).encode(), headers=headers) if post
           else Request(url + "?" + urlencode(params), headers=headers))
    for attempt in range(3):
        try:
            with urlopen(req, timeout=timeout) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 + attempt)


def decode(encoded):
    points, position, lat, lon = [], 0, 0, 0
    while position < len(encoded):
        pair = []
        for _ in range(2):
            number, shift = 0, 0
            while True:
                value = ord(encoded[position]) - 63
                position += 1
                number |= (value & 31) << shift
                shift += 5
                if value < 32:
                    break
            pair.append(~(number >> 1) if number & 1 else number >> 1)
        lat += pair[0]
        lon += pair[1]
        points.append([lat / 1e6, lon / 1e6])
    return points


def geometry(trip):
    points, times, elapsed = [], [], 0
    for leg in trip["legs"]:
        shape = decode(leg["shape"])
        for step in leg["maneuvers"]:
            start, end = step["begin_shape_index"], step["end_shape_index"]
            if end <= start:
                continue
            distances = [0.0]
            for a, b in zip(shape[start:end], shape[start+1:end+1]):
                distances.append(distances[-1] + math.hypot((b[1]-a[1])*math.cos(math.radians(a[0])), b[0]-a[0]))
            for idx in range(start, end + 1):
                point = shape[idx]
                if points and point == points[-1]:
                    continue
                if idx not in (start, end) and math.dist(points[-1], point) < 0.012:
                    continue
                fraction = distances[idx-start] / (distances[-1] or 1)
                points.append(point)
                times.append(round(elapsed + step["time"] * fraction, 2))
            elapsed += step["time"]
    return points, times


def routes(reverse=False):
    result = []
    start, finish = (SALT_LAKE, DENVER) if reverse else (DENVER, SALT_LAKE)
    for name, corridor, via in CORRIDORS:
        body = {"locations": [{"lat": p[0], "lon": p[1]} for p in (start, via, finish)],
                "costing": "truck", "units": "miles", "directions_type": "maneuvers"}
        raw = json.loads(fetch("https://valhalla1.openstreetmap.de/route", body, post=True))
        trip = raw["trip"]
        coords, times = geometry(trip)
        result.append({"name": name, "corridor": corridor, "coords": coords, "times": times,
                       "miles": trip["summary"]["length"], "seconds": trip["summary"]["time"]})
        print(name, len(coords), "shape points", flush=True)
        time.sleep(1.2)
    filename = "routes-reverse.json" if reverse else "routes.json"
    (OUT / filename).write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")


def basemap():
    bounds = [[36.8, -116.3], [44.0, -100.9]]
    def mercator(lat, lon):
        return [6378137*math.radians(lon), 6378137*math.log(math.tan(math.pi/4 + math.radians(lat)/2))]
    x1, y1 = mercator(*bounds[0])
    x2, y2 = mercator(*bounds[1])
    width = 2500
    height = round(width * (y2-y1) / (x2-x1))
    data = fetch("https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/export",
                 {"bbox": f"{x1},{y1},{x2},{y2}", "bboxSR": 3857, "imageSR": 3857,
                  "size": f"{width},{height}", "format": "jpg", "f": "image"})
    if not data.startswith(b"\xff\xd8"):
        raise ValueError(f"USGS returned a non-JPEG response: {data[:90]}")
    (OUT / "rockies.jpg").write_bytes(data)
    print("USGS basemap", len(data), "bytes", flush=True)


if __name__ == "__main__":
    if "--reverse-only" in sys.argv:
        routes(reverse=True)
    elif "--map-only" not in sys.argv:
        routes()
        routes(reverse=True)
    if "--routes-only" not in sys.argv and "--reverse-only" not in sys.argv:
        basemap()
