import test from "node:test";
import assert from "node:assert/strict";
import { riskLevel, summarize, rankRoutes } from "../src/lib/risk.js";
import { indexRoute, checkpoints, distinctRoute } from "../src/lib/geometry.js";
import { weatherAt } from "../src/lib/forecast.js";
import { departureEpoch } from "../src/lib/places.js";

test("wind and strictly greater load thresholds", () => {
  for (const [wind, load, expected] of [[24.99,45000,0],[25,0,1],[35,40000,2],[35,40001,3],[44.99,40001,3],[45,30000,3],[45,30001,4],[54.99,0,3],[55,0,4]]) {
    assert.equal(riskLevel({wind,rain:0,snow:0},load),expected);
  }
});
test("rain and snowfall boundary equality and No Travel endpoints", () => {
  for (const [rain,want] of [[.099,0],[.1,1],[.25,2],[.5,3],[1,3],[1.001,4]]) assert.equal(riskLevel({wind:0,rain,snow:0},0),want);
  for (const [snow,want] of [[.49,0],[.5,1],[1,2],[2,3],[3,3],[3.001,4]]) assert.equal(riskLevel({wind:0,rain:0,snow},0),want);
  assert.equal(riskLevel({wind:null,rain:0,snow:0},0),-1);
  assert.equal(riskLevel({wind:55,rain:null,snow:0},0),4);
});
test("checkpoints include exact endpoints and interpolate maneuver time", () => {
  const r = indexRoute({coords:[[0,0],[0,1],[0,2]], times:[0,80,100],seconds:100,miles:65});
  const pts=checkpoints(r,25,1000);
  assert.deepEqual(pts.map(c=>c.mile),[0,25,50,65]);
  assert.ok(pts[1].seconds>60 && pts[1].seconds<63);
  assert.equal(pts.at(-1).eta,101000);
  assert.equal(checkpoints({...r,miles:50},25,0).length,3);
});
test("risk miles close to route length and blocked or missing forecasts preclude recommendation", () => {
  const s = summarize({miles:65,seconds:100},[{mile:0,risk:0},{mile:50,risk:2},{mile:65,risk:3}]);
  assert.deepEqual(s.milesByRisk,[25,0,32.5,7.5,0]);
  const closed = summarize({miles:2,seconds:5},[{mile:0,risk:4},{mile:2,risk:0}]);
  const missing = summarize({miles:1,seconds:1},[{mile:0,risk:-1},{mile:1,risk:0}]);
  assert.equal(rankRoutes([closed,missing,s])[0],s);
  assert.equal(closed.eligible,false);
  assert.equal(missing.eligible,false);
});
test("recommendation uses severe miles, high miles, weighted average, then time", () => {
  const r = (severe,high,average,seconds) => ({eligible:true, milesByRisk:[0,0,high,severe,0], unknownMiles:0, average,seconds});
  const order=[r(0,0,.2,500),r(0,0,.2,700),r(0,0,.4,100),r(0,3,1,1),r(2,0,.1,1)];
  assert.deepEqual(rankRoutes([...order].reverse()),order);
});
test("hourly accumulated precipitation samples the arrival hour; missing values stay unknown", () => {
  const h={time:[3600,7200],wind_speed_10m:[10,30],temperature_2m:[40,50],rain:[0,.2],showers:[0,.1],snowfall:[0,1]};
  const w=weatherAt(h,5400000);
  assert.equal(w.wind,20); assert.equal(w.snow,1); assert.ok(Math.abs(w.rain-.3)<1e-8);
  assert.equal(weatherAt(h,7200001),null);
  assert.equal(weatherAt({...h,rain:[0,null]},5400000).rain,null);
});
test("departure uses the origin timezone through DST gaps and folds", () => {
  assert.equal(new Date(departureEpoch("2026-03-08T03:30","America/Denver")).toISOString(),"2026-03-08T09:30:00.000Z");
  assert.throws(()=>departureEpoch("2026-03-08T02:30","America/Denver"));
  assert.equal(new Date(departureEpoch("2026-11-01T01:30","America/Denver")).toISOString(),"2026-11-01T07:30:00.000Z");
});

test("overlapping long-haul alternatives are compared against road segments", () => {
  const route=coords=>indexRoute({coords,miles:2100,seconds:90000});
  const direct=route([[33,-116],[33,-100],[33,-83]]);
  const same=route([[33,-116],[33,-110],[33,-100],[33,-90],[33,-83]]);
  const alternate=route([[33,-116],[35,-101],[33,-83]]);
  assert.equal(distinctRoute(same,[direct]),false);
  assert.equal(distinctRoute(alternate,[direct]),true);
});
