import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Info,
  MapPin,
  Milestone,
  ShieldCheck,
  Signpost,
  X,
} from "lucide-react";
import { LEVELS, RISK_COLORS, RISK_KEYS } from "../lib/risk.js";
import { duration, timeText } from "../lib/places.js";
import { ROUTE_COLORS } from "./MapPanel.jsx";

export function RouteCards({ trip, active, onSelect, onDetails, onGuide }) {
  return (
    <section className="comparison">
      <div className="comparison-heading">
        <div>
          <h2>Route comparison</h2>
          <span className="count">{trip?.routes.length ?? 0} options</span>
        </div>
        <button className="text-button" onClick={onGuide}>
          <Info size={15} />
          Ranking criteria
        </button>
      </div>
      {trip && !trip.recommended && (
        <p className="notice" role="status">
          No route can be recommended. Each option has a No Travel checkpoint or incomplete weather
          coverage.
        </p>
      )}
      {trip && trip.routes.length < 3 && (
        <p className="notice">
          The routing provider found {trip.routes.length} distinct truck{" "}
          {trip.routes.length === 1 ? "route" : "routes"} for this trip.
        </p>
      )}
      <div className="route-grid">
        {trip?.routes.map((r, i) => {
          const best = r.id === trip.recommended;
          return (
            <article
              key={r.id}
              className={"route-card" + (active === r.id ? " selected" : "")}
              style={{ "--route": ROUTE_COLORS[i] }}
            >
              <button
                className="route-select"
                aria-label={"Select " + r.name + " on the map"}
                aria-pressed={active === r.id}
                onClick={() => onSelect(r.id)}
              >
                <div className="route-topline">
                  <span className="route-id">
                    <i />
                    Route {String(i + 1).padStart(2, "0")}
                  </span>
                  {best ? (
                    <span className="best-tag">
                      <ShieldCheck size={13} />
                      Recommended
                    </span>
                  ) : (
                    <span className={"level-tag " + (r.incomplete ? "unknown" : RISK_KEYS[r.peak])}>
                      {r.incomplete ? "Incomplete" : LEVELS[r.peak] + (r.peak === 4 ? "" : " risk")}
                    </span>
                  )}
                </div>
                <div className="route-name">
                  <h3>Via {r.name}</h3>
                  <span>{r.corridor}</span>
                </div>
                <div className="route-stats">
                  <span>
                    <Clock3 size={16} />
                    <b>{duration(r.seconds)}</b>
                  </span>
                  <i />
                  <span>
                    <Milestone size={17} />
                    <b>{Math.round(r.miles).toLocaleString()} mi</b>
                  </span>
                </div>
                <div className="risk-strip" aria-label="Distance by weather risk">
                  {r.milesByRisk.map(
                    (v, k) =>
                      v > 0 && (
                        <i
                          key={k}
                          title={Math.round(v) + " " + LEVELS[k] + " miles"}
                          style={{ flex: v, background: RISK_COLORS[k] }}
                        />
                      ),
                  )}
                  {r.unknownMiles > 0 && <i style={{ flex: r.unknownMiles, background: "#919a9d" }} />}
                </div>
                <div className="exposure">
                  <span>
                    <b>{Math.round(r.milesByRisk[3])}</b> severe mi
                  </span>
                  <span>
                    <b>{Math.round(r.milesByRisk[2])}</b> high mi
                  </span>
                </div>
              </button>
              <button className="card-footer" onClick={() => onDetails(r.id)}>
                <span>
                  <MapPin size={14} />
                  {r.checkpoints.length} checkpoints
                </span>
                <ChevronRight size={16} />
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Dialog({ title, icon, children, onClose, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"dialog" + (wide ? " wide" : "")}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-content">
        <header>
          <div className="section-icon">{icon}</div>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close dialog" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function RiskGuide({ onClose }) {
  return (
    <Dialog title="Risk guide" icon={<ShieldCheck size={20} />} onClose={onClose} wide>
      <p>
        Each checkpoint takes the highest risk from wind, rain, and snow at the truck’s estimated arrival
        time.
      </p>
      <div className="table-scroll">
        <table className="risk-table">
          <thead>
            <tr>
              {["Risk", "Wind · mph", "Rain · in/hr", "Snow · in/hr"].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ["Low", "< 25", "< 0.10", "< 0.5"],
              ["Moderate", "25 to < 35", "0.10 to < 0.25", "0.5 to < 1"],
              ["High", "35 to < 45", "0.25 to < 0.50", "1 to < 2"],
              ["Severe", "45 to < 55", "0.50 to 1.00", "2 to 3"],
              ["No Travel", "55 or more", "> 1.00", "> 3"],
            ].map((row, i) => (
              <tr key={row[0]}>
                {row.map((v, j) => (
                  <td key={j}>
                    {j === 0 ? (
                      <span className={"level-tag " + RISK_KEYS[i]}>
                        <i />
                        {v}
                      </span>
                    ) : (
                      v
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Load adjustments</h3>
      <ul>
        <li>At 55 mph or more, every load is No Travel.</li>
        <li>From 45 to under 55 mph, loads over 30,000 lb are No Travel.</li>
        <li>From 35 to under 45 mph, loads over 40,000 lb are Severe.</li>
      </ul>
      <h3>How routes are ranked</h3>
      <p>
        Routes with complete forecasts and zero No Travel checkpoints qualify. The planner compares
        severe miles first, then high miles, distance-weighted average risk, and finally travel time.
      </p>
      <p className="fineprint">
        A checkpoint represents the road halfway to its neighbors. The forecast slider shows corridor
        weather at one time. Checkpoint levels always use arrival times.
      </p>
    </Dialog>
  );
}

export function CheckpointLog({ trip, initial, onClose, onLocate }) {
  const [id, setId] = useState(initial || trip.routes[0].id);
  const r = trip.routes.find((route) => route.id === id) ?? trip.routes[0];
  const format = (n, d = 0) => (Number.isFinite(n) ? Number(n).toFixed(d) : "—");
  return (
    <Dialog title="Checkpoint log" icon={<Signpost size={20} />} onClose={onClose} wide>
      <div className="log-tabs">
        {trip.routes.map((route, i) => (
          <button key={route.id} aria-pressed={r.id === route.id} onClick={() => setId(route.id)}>
            <i style={{ background: ROUTE_COLORS[i] }} />
            {route.name}
          </button>
        ))}
      </div>
      <div className="log-summary">
        <b>{r.corridor}</b>
        <span>
          {Math.round(r.miles)} mi · {duration(r.seconds)} · {r.checkpoints.length} checkpoints
        </span>
      </div>
      <div className="log-metrics">
        <span>
          Severe miles<b>{r.milesByRisk[3].toFixed(1)}</b>
        </span>
        <span>
          High miles<b>{r.milesByRisk[2].toFixed(1)}</b>
        </span>
        <span>
          Average risk<b>{r.average?.toFixed(2) ?? "—"} / 4</b>
        </span>
      </div>
      <p className="small-copy">
        ETAs use {trip.origin.zone.replaceAll("_", " ")}. Select a mile to locate its checkpoint on the
        map.
      </p>
      <div className="table-scroll checkpoint-table">
        <table>
          <thead>
            <tr>
              {["Mile", "ETA", "Wind", "Rain", "Snow", "Risk"].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.checkpoints.map((p) => (
              <tr key={p.index}>
                <td>
                  <button className="mile-link" onClick={() => onLocate(r.id, p.index)}>
                    {Math.round(p.mile)}
                    <ArrowUpRight size={13} />
                  </button>
                </td>
                <td>{timeText(p.eta, trip.origin.zone, { weekday: "short" })}</td>
                <td>{format(p.weather?.wind)} mph</td>
                <td>{format(p.weather?.rain, 2)} in/hr</td>
                <td>{format(p.weather?.snow, 2)} in/hr</td>
                <td>
                  <span className={"level-tag " + (RISK_KEYS[p.risk] || "unknown")}>
                    {LEVELS[p.risk] || "Unknown"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
