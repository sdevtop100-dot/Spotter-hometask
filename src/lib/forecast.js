import { riskLevel } from "./risk.js";

export function weatherAt(hourly, epochMs) {
  if (!hourly?.time?.length) return null;
  const sec = epochMs / 1000;
  const first = hourly.time[0], last = hourly.time.at(-1);
  if (sec < first || sec > last) return null;
  const pos = (sec - first) / 3600;
  const a = Math.floor(pos), b = Math.ceil(pos), fraction = pos - a;
  const blend = key => {
    const x = hourly[key]?.[a], y = hourly[key]?.[b];
    return Number.isFinite(x) && Number.isFinite(y) ? x + (y - x) * fraction : null;
  };
  // Precipitation is accumulated over the preceding hour in the provider feed.
  const rain = hourly.rain?.[b], showers = hourly.showers?.[b], snow = hourly.snowfall?.[b];
  return {wind: blend("wind_speed_10m"), temp: blend("temperature_2m"),
    rain: Number.isFinite(rain) && Number.isFinite(showers) ? rain + showers : null,
    snow: Number.isFinite(snow) ? snow : null};
}

export function corridorGrid(routes) {
  const points = routes.flatMap(r => r.checkpoints.map(c => c.coord));
  const lats = points.map(p => p[0]), lons = points.map(p => p[1]);
  const south = Math.min(...lats), north = Math.max(...lats);
  const west = Math.min(...lons), east = Math.max(...lons);
  const dy = Math.max((north - south) / 5, (east - west) / 22, 0.006);
  const dx = Math.max((east - west) / 10, dy * 0.65, 0.008);
  const grid = [];
  for (let y = south - dy; y <= north + dy * 1.4; y += dy) {
    for (let x = west - dx; x <= east + dx * 1.4; x += dx) {
      if (points.some(p => ((p[0] - y) / dy) ** 2 + ((p[1] - x) / dx) ** 2 < 5)) {
        grid.push([Math.min(89.9, Math.max(-89.9, y)), Math.min(180, Math.max(-180, x))]);
      }
    }
  }
  return {grid, dx, dy};
}

export function heatFrames(grid, getter, departure, weight) {
  return grid.map(coord => ({
    coord,
    values: Array.from({length:49}, (_, h) => riskLevel(getter(coord, departure + h * 3600000), weight))
  }));
}
