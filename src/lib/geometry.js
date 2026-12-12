const RAD = Math.PI / 180;
const EARTH_MILES = 3958.7613;

export function distance(a, b) {
  const sinLat = Math.sin((b[0] - a[0]) * RAD / 2);
  const sinLon = Math.sin((b[1] - a[1]) * RAD / 2);
  const h = sinLat ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * sinLon ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.sqrt(Math.min(1, h)));
}

function cumulative(coords) {
  const miles = [0];
  for (let i = 1; i < coords.length; i++) miles.push(miles[i - 1] + distance(coords[i - 1], coords[i]));
  return miles;
}

export function decodeShape(encoded) {
  const coords = [];
  let pos = 0, lat = 0, lon = 0;
  function delta() {
    let n = 0, shift = 0, value;
    do {
      if (pos >= encoded.length || shift > 30) throw new Error("Invalid routing geometry.");
      value = encoded.charCodeAt(pos++) - 63;
      n |= (value & 31) << shift;
      shift += 5;
    } while (value >= 32);
    return n & 1 ? ~(n >> 1) : n >> 1;
  }
  while (pos < encoded.length) {
    lat += delta();
    lon += delta();
    coords.push([lat / 1e6, lon / 1e6]);
  }
  return coords;
}

export function normalizeTrip(trip) {
  if (!trip?.legs?.length || !trip.summary?.length) throw new Error("The routing service returned an empty path.");
  const coords = [], times = [], roads = new Map();
  let elapsed = 0;
  for (const leg of trip.legs) {
    const shape = decodeShape(leg.shape);
    const cumulativeMiles = cumulative(shape);
    const legTimes = Array(shape.length).fill(0);
    for (const step of leg.maneuvers ?? []) {
      const first = step.begin_shape_index, last = step.end_shape_index;
      const duration = Number(step.time) || 0;
      const length = cumulativeMiles[last] - cumulativeMiles[first];
      for (let i = first; i <= last; i++) {
        const part = length > 0 ? (cumulativeMiles[i] - cumulativeMiles[first]) / length : 0;
        legTimes[i] = elapsed + duration * part;
      }
      const street = (step.street_names ?? []).find(n => /^(?:I|US|SR|CO|UT|WY)[ -]?\d/i.test(n))
        ?? step.street_names?.[0];
      if (street) roads.set(street, (roads.get(street) ?? 0) + step.length);
      elapsed += duration;
    }
    const start = coords.length ? 1 : 0;
    for (let i = start; i < shape.length; i++) {
      coords.push(shape[i]);
      times.push(legTimes[i]);
    }
  }
  const highways = [...roads].sort((a, b) => b[1] - a[1]).map(([street]) =>
    street.replace(/^(I|US) (\d)/, "$1-$2").replace(/^(\w+-?\d+) (North|South|East|West)$/i, "$1"));
  return {coords, times, name:highways[0] ?? "Truck route", highways,
    miles: trip.summary.length, seconds: trip.summary.time};
}

export function indexRoute(route) {
  const actual = cumulative(route.coords);
  const length = actual.at(-1), time = route.times?.at(-1);
  if (!length || !(route.miles > 0)) throw new Error("The route has no measurable distance.");
  const milesAxis = actual.map(n => n / length * route.miles);
  const timeAxis = time > 0 ? route.times.map(t => t / time * route.seconds) : actual.map(n => n / length * route.seconds);
  return {...route, milesAxis, timeAxis};
}

export function pointAt(route, mile) {
  let left = 1, right = route.milesAxis.length - 1;
  while (left < right) {
    const mid = (left + right) >> 1;
    if (route.milesAxis[mid] < mile) left = mid + 1;
    else right = mid;
  }
  const a = left - 1, b = left;
  const fraction = Math.min(1, Math.max(0, (mile - route.milesAxis[a]) / (route.milesAxis[b] - route.milesAxis[a] || 1)));
  const lerp = (x, y) => x + (y - x) * fraction;
  return {mile, coord: route.coords[a].map((x, i) => lerp(x, route.coords[b][i])),
    seconds: lerp(route.timeAxis[a], route.timeAxis[b])};
}

export function checkpoints(route, interval, departure) {
  if (![10, 25, 50].includes(interval)) throw new Error("Choose 10, 25, or 50 mile checkpoints.");
  const result = [];
  for (let mile = 0; mile < route.miles - 0.00001; mile += interval) result.push(pointAt(route, mile));
  result.push(pointAt(route, route.miles));
  return result.map((point, index) => ({...point, index, eta: departure + point.seconds * 1000}));
}

export function distinctRoute(candidate, routes) {
  const samples = Array.from({length: 21}, (_, i) => pointAt(candidate, candidate.miles * i / 20).coord);
  return routes.every(other => {
    const tolerance = Math.max(0.35, Math.min(5, candidate.miles * 0.012));
    const unique = samples.filter(point => {
      const lonScale = Math.cos(point[0] * RAD);
      for (let i = 1; i < other.coords.length; i++) {
        const a = other.coords[i - 1], b = other.coords[i];
        const dx = (b[1] - a[1]) * lonScale, dy = b[0] - a[0];
        const x = (point[1] - a[1]) * lonScale, y = point[0] - a[0];
        const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(x - t * dx, y - t * dy) * RAD * EARTH_MILES <= tolerance) return false;
      }
      return true;
    });
    return unique.length >= 2;
  });
}
