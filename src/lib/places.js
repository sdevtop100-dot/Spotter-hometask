export const DENVER = {label:"Denver, CO", name:"Denver", region:"Colorado", country:"US", zone:"America/Denver", coord:[39.7392,-104.9903]};
export const SALT_LAKE = {label:"Salt Lake City, UT", name:"Salt Lake City", region:"Utah", country:"US", zone:"America/Denver", coord:[40.7608,-111.8910]};
const states = Object.fromEntries("AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming".split("|").map(p => [p.slice(3), p.slice(0, 2)]));
export async function api(service, data, signal) {
  if (import.meta.env?.MODE === "pages") {
    const { publicRequest } = await import("./preview.js");
    return publicRequest(service, data, signal);
  }
  const response = await fetch("/api/" + service + "/", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data), signal});
  let result;
  try { result = await response.json(); } catch { throw new Error("The planning service is unavailable. Please try again."); }
  if (!response.ok) throw new Error(result.error || "The provider could not complete this request.");
  return result;
}

export function assetPath(filename) {
  return (import.meta.env?.BASE_URL || "/") + filename;
}

export async function findPlaces(query, signal) {
  const [name, qualifier] = query.trim().split(",").map(s => s.trim().toLowerCase());
  if (name.length < 2) return [];
  const {results = []} = await api("places", {name}, signal);
  const items = results.filter(p => p.timezone).map(p => {
    const region = p.admin1 || p.country;
    const abbrev = p.country_code === "US" ? states[region] : null;
    const label = p.name + ", " + (abbrev || [region, p.country_code].filter(Boolean).join(", "));
    return {label, name:p.name, region, country:p.country_code, zone:p.timezone, coord:[p.latitude, p.longitude]};
  });
  return items.filter(p => !qualifier || [p.region, states[p.region], p.country, p.label.split(", ").slice(1).join(", ")]
    .some(s => s?.toLowerCase().startsWith(qualifier))).slice(0, 7);
}

export function localStamp(epoch, zone) {
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:zone, year:"numeric", month:"2-digit",
    day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23"}).formatToParts(epoch);
  const p = Object.fromEntries(parts.map(({type, value}) => [type, value]));
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}

export function departureEpoch(stamp, zone) {
  const target = Date.parse(stamp + ":00Z");
  if (!Number.isFinite(target)) throw new Error("Choose a valid departure date and time.");
  // Trying the offsets on either side handles DST changes, including 30-minute offsets.
  const offsets = [-24, 0, 24].map(h => {
    const instant = target + h * 3600000;
    return Date.parse(localStamp(instant, zone) + ":00Z") - instant;
  });
  const matches = [...new Set(offsets)].map(offset => target - offset).filter(t => localStamp(t, zone) === stamp);
  if (!matches.length) throw new Error("That local time falls in a daylight-saving gap. Choose another departure time.");
  return Math.min(...matches);
}

export function timeText(epoch, zone, options = {}) {
  return new Intl.DateTimeFormat("en-US", {timeZone:zone, hour:"numeric", minute:"2-digit", ...options}).format(epoch);
}
export function duration(seconds) {
  const mins = Math.round(seconds / 60);
  return Math.floor(mins / 60) + "h " + String(mins % 60).padStart(2, "0") + "m";
}
