import providers from "../../providers.json";

// GitHub Pages serves static files. This transport uses the same public APIs and
// units as the Django gateway. Both editions use the same ETA and ranking code.
const cache = new Map();

export async function publicRequest(service, data, signal) {
  const key = JSON.stringify([service, data]);
  const hit = cache.get(key);
  if (hit && Date.now() < hit.expires) return hit.value;
  const config = providers[service];
  const url = new URL(config.url);
  const fields = { ...config.fixed };
  const options = { signal };
  if (service === "routes") {
    fields.locations = data.points.map(([lat, lon]) => ({ lat, lon }));
    if (fields.locations.length === 2 && !data.single) fields.alternates = 2;
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(fields);
  } else {
    if (service === "places") {
      fields.name = data.name;
    } else {
      fields.latitude = data.points.map(p => p[0].toFixed(4)).join(",");
      fields.longitude = data.points.map(p => p[1].toFixed(4)).join(",");
      fields.start_date = data.start;
      fields.end_date = data.end;
    }
    url.search = new URLSearchParams(fields);
  }
  const response = await fetch(url, options);
  if (!response.ok) {
    if (response.status === 429) throw new Error("Provider request limit reached. Try again shortly.");
    throw new Error("The " + service + " provider could not complete this request.");
  }
  const value = await response.json();
  if (cache.size >= 256) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expires: Date.now() + config.ttl * 1000 });
  return value;
}
