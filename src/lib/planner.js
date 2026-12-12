import { api, assetPath, DENVER, SALT_LAKE } from "./places.js";
import { checkpoints, distance, distinctRoute, indexRoute, normalizeTrip, pointAt } from "./geometry.js";
import { corridorGrid, heatFrames, weatherAt } from "./forecast.js";
import { rankRoutes, riskLevel, summarize } from "./risk.js";

const DAY = 86400000;
const coordKey = p => p.map(n => n.toFixed(4)).join(",");
const day = ms => new Date(ms).toISOString().slice(0, 10);
const around = (a,b) => distance(a.coord,b.coord) < 3;
export const examplePair = (a,b) => a && b && ((around(a,DENVER) && around(b,SALT_LAKE)) || (around(a,SALT_LAKE) && around(b,DENVER)));

export function exampleWeather([lat, lon], hour) {
  const wave = Math.sin(hour * Math.PI / 24);
  const cell = (y,x,sy,sx) => Math.exp(-(((lat-y)/sy)**2 + ((lon-x)/sx)**2));
  const front = cell(39.15 + .35*wave, -108.1 + .85*wave, .95, 1.8);
  const basin = cell(40.44 - .16*wave, -109.7 + .28*wave, .7, 1.38);
  const plains = cell(41.55, -106.6 + .4*wave, .56, 1.1);
  return {wind: 13 + 19*front + 26*basin + 9*plains + 2.5*wave,
    rain: .014 + .59*front + .13*basin,
    snow: .05 + 1.42*basin + 1.5*front,
    temp: 46 - 16*front - 11*basin + 4*wave};
}

async function exampleRoutes(reverse, signal) {
  const response = await fetch(assetPath(reverse ? "example/routes-reverse.json" : "example/routes.json"), {signal});
  if (!response.ok) throw new Error("The example routes could not be loaded.");
  const routes = await response.json();
  return routes.map(indexRoute);
}

async function liveRoutes(origin, destination, signal) {
  const a = origin.coord, b = destination.coord;
  const routes = [];
  const add = (trip, name, corridor) => {
    if (!trip?.legs) return;
    const r = indexRoute(normalizeTrip(trip));
    if (routes.length && (r.miles > routes[0].miles*1.95 + 10 || !distinctRoute(r, routes))) return;
    const unused = r.highways.find(highway => routes.every(existing => existing.name !== highway));
    const label = name || unused || (routes.length ? r.name + " · Alt " + routes.length : r.name);
    routes.push({...r, name:label, corridor:corridor || (routes.length ? "Alternate corridor " + routes.length : "Direct corridor")});
  };
  if (examplePair(origin, destination)) {
    const vias = [[[41.7911,-107.2387],"I-80","Northern corridor"],[[40.4555,-109.5287],"US-40","Central corridor"],[[39.0714,-108.5513],"I-70","Southern corridor"]];
    for (const [via, name, corridor] of vias) {
      const result = await api("routes", {points:[a,via,b]}, signal);
      add(result.trip, name, corridor);
    }
    return routes;
  }
  let direct;
  try {
    direct = await api("routes", {points:[a,b]}, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    direct = await api("routes", {points:[a,b], single:true}, signal);
  }
  add(direct.trip);
  for (const alternate of direct.alternates || []) {
    if (routes.length < 3) add(alternate.trip ?? alternate);
  }
  if (!routes.length) throw new Error("No truck route was found between those locations.");
  const reference = routes[0];
  const cos = Math.max(.15, Math.cos((a[0] + b[0]) * Math.PI / 360));
  const dLat = b[0]-a[0], dLon = (b[1]-a[1])*cos, size = Math.hypot(dLat, dLon) || 1;
  for (const [fraction, deviation] of [[.5,.13],[.5,-.14],[.62,.23],[.38,-.24]]) {
    if (routes.length >= 3) break;
    const mid = pointAt(reference, reference.miles*fraction).coord;
    const offset = Math.min(42, reference.miles*Math.abs(deviation))*Math.sign(deviation)/69;
    const via = [mid[0]+dLon/size*offset, mid[1]-dLat/size*offset/cos];
    try {
      const result = await api("routes", {points:[a,via,b]}, signal);
      add(result.trip);
    } catch (error) { if (signal?.aborted) throw error; }
  }
  return routes;
}

async function loadWeather(points, depart, through, signal, progress) {
  const unique = [...new Map(points.map(p => [coordKey(p), p])).values()];
  const rows = new Map(), batches = [];
  for (let i=0; i<unique.length; i+=24) batches.push(unique.slice(i,i+24));
  let next = 0, done = 0;
  async function work() {
    while (next < batches.length) {
      const batch = batches[next++];
      const response = await api("weather", {points:batch, start:day(depart - 3600000), end:day(through + 3600000)}, signal);
      const data = Array.isArray(response) ? response : [response];
      if (data.length !== batch.length) throw new Error("The forecast provider returned an incomplete batch. Try again.");
      batch.forEach((p,i) => rows.set(coordKey(p), data[i]?.hourly));
      progress?.("Sampling weather " + (++done) + " of " + batches.length);
    }
  }
  await Promise.all([work(), work()]);
  return (point, time) => weatherAt(rows.get(coordKey(point)), time);
}

export async function planTrip(input, {signal, progress} = {}) {
  const {origin, destination, departure, weight, interval} = input;
  if (!origin || !destination) throw new Error("Choose an origin and a destination.");
  if (!Number.isFinite(weight) || weight < 0) throw new Error("Enter a nonnegative load weight.");
  if (distance(origin.coord, destination.coord) < .15) throw new Error("Choose two different locations.");
  const sample = input.mode === "example" && examplePair(origin, destination);
  if (!sample && (departure < Date.now()-60000 || departure > Date.now()+13*DAY)) {
    throw new Error("Choose a future departure within 13 days so the full 48-hour forecast is available.");
  }
  progress?.("Finding truck routes");
  const raw = sample ? await exampleRoutes(around(origin,SALT_LAKE), signal) : await liveRoutes(origin, destination, signal);
  if (!raw.length) throw new Error("No distinct truck routes were returned.");
  const routes = raw.map((r,i) => ({...r, id:"r"+i, checkpoints:checkpoints(r, interval, departure)}));
  const {grid, dx, dy} = corridorGrid(routes);
  const through = departure + Math.max(48*3600, ...routes.map(r => r.seconds))*1000;
  const getter = sample ? (coord,t) => exampleWeather(coord, (t-departure)/3600000)
    : await loadWeather([...routes.flatMap(r => r.checkpoints.map(c => c.coord)), ...grid], departure, through, signal, progress);
  const ranked = rankRoutes(routes.map(r => summarize(r, r.checkpoints.map(c => {
    const weather = getter(c.coord,c.eta);
    return {...c, weather, risk:riskLevel(weather,weight)};
  }))));
  return {...input, sample, routes:ranked, recommended:ranked.find(r => r.eligible)?.id ?? null,
    heat:heatFrames(grid, getter, departure, weight), dx, dy};
}
