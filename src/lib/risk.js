export const LEVELS = ["Low", "Moderate", "High", "Severe", "No Travel"];
export const RISK_COLORS = ["#388a68", "#e7ba49", "#e78338", "#dc5553", "#83364e"];
export const RISK_KEYS = ["low", "moderate", "high", "severe", "closed"];
export const UNKNOWN = -1;

export function riskLevel(weather, load) {
  if (!weather) return UNKNOWN;
  const { wind, rain, snow } = weather;
  const valid = value => Number.isFinite(value) && value >= 0;
  if (wind >= 55 || (wind >= 45 && load > 30000) || rain > 1 || snow > 3) return 4;
  if (![wind, rain, snow].every(valid)) return UNKNOWN;
  const windRisk = wind >= 45 || (wind >= 35 && load > 40000) ? 3 : wind >= 35 ? 2 : wind >= 25 ? 1 : 0;
  const rainRisk = rain >= 0.5 ? 3 : rain >= 0.25 ? 2 : rain >= 0.1 ? 1 : 0;
  const snowRisk = snow >= 2 ? 3 : snow >= 1 ? 2 : snow >= 0.5 ? 1 : 0;
  return Math.max(windRisk, rainRisk, snowRisk);
}

export function summarize(route, checkpoints) {
  const milesByRisk = [0, 0, 0, 0, 0];
  let unknownMiles = 0;
  // Each checkpoint represents the road out to the midpoint on either side.
  for (let i = 1; i < checkpoints.length; i++) {
    const half = (checkpoints[i].mile - checkpoints[i - 1].mile) / 2;
    for (const point of [checkpoints[i - 1], checkpoints[i]]) {
      if (point.risk === UNKNOWN) unknownMiles += half;
      else milesByRisk[point.risk] += half;
    }
  }
  const known = milesByRisk.reduce((sum, n) => sum + n, 0);
  const average = known ? milesByRisk.reduce((sum, n, i) => sum + n * i, 0) / known : null;
  const incomplete = checkpoints.some(p => p.risk === UNKNOWN);
  const peak = Math.max(...checkpoints.map(p => p.risk));
  return { ...route, checkpoints, milesByRisk, unknownMiles, average, peak, incomplete,
    eligible: !incomplete && peak < 4 };
}

export function rankRoutes(routes) {
  return [...routes].sort((a, b) => Number(b.eligible) - Number(a.eligible)
    || a.milesByRisk[4] - b.milesByRisk[4] || a.unknownMiles - b.unknownMiles
    || a.milesByRisk[3] - b.milesByRisk[3] || a.milesByRisk[2] - b.milesByRisk[2]
    || (a.average ?? Infinity) - (b.average ?? Infinity) || a.seconds - b.seconds);
}
