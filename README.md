# Haulcast

Haulcast compares truck routes using the weather a driver is expected to encounter along the way. Enter the origin, destination, local departure time, cargo weight, and checkpoint spacing. Select a route or checkpoint on the map to inspect the forecast behind its ranking.

- [Open the hosted planner](https://sdevtop100-dot.github.io/Spotter-hometask/)
- [Download the 6 min 21 sec walkthrough](https://github.com/sdevtop100-dot/Spotter-hometask/releases/download/v1.0.0/Haulcast-walkthrough.mp4)

## Try a trip

The planner opens with three recorded truck paths from Denver to Salt Lake City and illustrative weather. The sample works offline after the app assets load. Select **Live forecast** for current provider data. Entering a different city pair also uses live planning.

- Choose **10, 25, or 50 mi** between checkpoints. Each route includes its origin and destination.
- Select a highway label for the route summary. Select a checkpoint for its ETA, wind, rain, snow, and risk.
- Open **Checkpoint log** for the complete table. Select a mile to locate the corresponding checkpoint.
- Use the **0–48 h** slider or playback control to inspect the corridor at one forecast hour. Checkpoint ratings stay tied to each truck arrival.

## Run locally

Requires Python 3.11+ and Node.js 22.12+. From the repository root, create and activate a Python virtual environment, then install the dependencies.

```sh
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS or Linux
# source .venv/bin/activate

python -m pip install -r requirements.txt
npm ci
```

For a production-style local run, build React and serve the frontend and API together. Open [the planner at localhost](http://127.0.0.1:8000).

```sh
npm run build
python -m waitress --listen=127.0.0.1:8000 --threads=8 haulcast.wsgi:application
```

For frontend development, run `python manage.py runserver 127.0.0.1:8000` and `npm run dev` in separate terminals. Vite forwards API requests to Django.

## How route planning works

1. **Resolve locations.** Open-Meteo geocoding returns city or postal-code matches with region and time zone. The departure date and time belong to the origin. During a repeated daylight-saving hour the earlier occurrence is selected. A nonexistent local time prompts a correction.
2. **Find truck paths.** Valhalla uses truck costing and OpenStreetMap road access data. The planner requests alternatives and, when needed, tries bounded intermediate waypoints. It compares road geometry to discard duplicates. If fewer than three distinct paths exist within the search, the interface reports the number returned.
3. **Sample at arrival.** Checkpoints follow accumulated distance on the road geometry. Elapsed maneuver times determine ETA along the path. Live weather requests are deduplicated and batched. Wind is interpolated between hourly readings. Rain plus showers and snowfall use the hourly accumulation containing the ETA.
4. **Compute exposure.** Each checkpoint represents the distance to the midpoint on either side. The final partial interval contributes its actual mileage. Average risk is the distance-weighted mean of the five levels numbered zero through four.
5. **Rank eligible routes.** Any No Travel checkpoint or missing checkpoint forecast makes a route ineligible. Eligible options are sorted by severe miles, high miles, average risk, then travel time, all ascending. If no route qualifies, the planner displays that outcome.
6. **Draw the corridor forecast.** A separate grid around the routes supplies 49 hourly frames beginning at departure. The map interpolates nearby forecast samples and fades at the coverage boundary. It reuses interpolation weights while the slider moves.

Travel times exclude driver breaks. The entered weight adjusts weather risk. Valhalla uses its truck profile defaults for vehicle dimensions and gross weight.

## Checkpoint rules

| Risk | Sustained wind (mph) | Liquid rain (in/hr) | Snow (in/hr) |
| --- | --- | --- | --- |
| Low | <25 | <0.10 | <0.5 |
| Moderate | 25 to <35 | 0.10 to <0.25 | 0.5 to <1 |
| High | 35 to <45 | 0.25 to <0.50 | 1 to <2 |
| Severe | 45 to <55 | 0.50 through 1.00 | 2 through 3 |
| No Travel | ≥55 | >1.00 | >3 |

The highest applicable condition wins. At 45 to under 55 mph, loads **over 30,000 lb** are No Travel. At 35 to under 45 mph, loads **over 40,000 lb** are Severe. A known No Travel condition takes precedence even if another reading is missing.

## API and implementation

React and Leaflet render the planner. The pure modules in `src/lib/` handle route geometry, local time conversion, weather sampling, and deterministic ranking. Django validates and caches requests to fixed provider endpoints. The production process serves the built React files through WhiteNoise.

| Endpoint | Method | Input |
| --- | --- | --- |
| `/api/health/` | GET | Returns service status |
| `/api/places/` | POST | `{"name":"Denver"}` |
| `/api/routes/` | POST | `{"points":[[39.7392,-104.9903],[40.7608,-111.8910]]}` |
| `/api/weather/` | POST | Up to 32 latitude/longitude pairs in `points` and UTC `start` / `end` dates in YYYY-MM-DD format |

Send JSON with the `application/json` content type. The gateway caches successful geocoding for 24 hours, routing for six hours, and forecasts for 30 minutes per server process. Live departures are limited to the next 13 days to leave room for the 48-hour map forecast. Provider outages and rate limits surface in the form.

## Verification

```sh
npm test
python manage.py test haulcast
python manage.py check
npm run build
```

Tests cover threshold equality, load overrides, route ranking, incomplete weather, final partial intervals, maneuver-time interpolation, origin time zones, route deduplication, gateway validation, caching, and upstream failures.

## Deployment

The GitHub Pages edition runs the React planner and calls the public data providers directly. Both editions use the same ETA sampling and recommendation engine. The default local and container builds use the Django gateway.

The multi-stage Dockerfile builds the React client and serves it with Django and Waitress. Configure `DJANGO_ALLOWED_HOSTS` with the deployed hostname and set `DJANGO_SECRET_KEY` for production. The process reads `PORT` and defaults to 8000. Render deployments automatically allow the assigned Render hostname. [Deploy this repository on Render](https://render.com/deploy?repo=https://github.com/sdevtop100-dot/Spotter-hometask)

## Data sources

Truck routing uses Valhalla and OpenStreetMap. [Valhalla routing reference](https://valhalla.github.io/valhalla/api/turn-by-turn/api-reference/) · [OpenStreetMap attribution](https://www.openstreetmap.org/copyright)

Forecasts and place searches use Open-Meteo. The public services have their own usage limits. [Forecast documentation](https://open-meteo.com/en/docs) · [Geocoding documentation](https://open-meteo.com/en/docs/geocoding-api)

The regional example basemap comes from the USGS National Map. Street tiles provide detail beyond the example corridor. The `scripts/refresh-example.py` script refreshes the recorded routes and USGS export. [USGS National Map](https://www.usgs.gov/programs/national-geospatial-program/national-map)
