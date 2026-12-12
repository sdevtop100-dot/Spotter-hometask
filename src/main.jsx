import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  Check,
  ChevronDown,
  FlaskConical,
  Layers,
  ListTree,
  Radio,
  Route,
} from "lucide-react";
import "@fontsource-variable/dm-sans/wght.css";
import "./style.css";
import TripForm from "./components/TripForm.jsx";
import MapPanel from "./components/MapPanel.jsx";
import { CheckpointLog, Dialog, RiskGuide, RouteCards } from "./components/Results.jsx";
import { DENVER, SALT_LAKE, assetPath, departureEpoch, findPlaces, localStamp } from "./lib/places.js";
import { examplePair, planTrip } from "./lib/planner.js";

const field = (place) => ({ text: place.label, place });
function initialForm() {
  const date = localStamp(Date.now() + 86400000, DENVER.zone).slice(0, 10);
  return {
    origin: field(DENVER),
    destination: field(SALT_LAKE),
    date,
    time: "08:00",
    weight: "32,000",
    interval: 25,
  };
}
async function resolvePlace(value, signal) {
  if (value.place) return value.place;
  const text = value.text.trim(),
    lower = text.toLowerCase();
  const local = [DENVER, SALT_LAKE].find((p) =>
    [p.label, p.name].some((s) => s.toLowerCase() === lower),
  );
  if (local) return local;
  const places = await findPlaces(text, signal);
  const exact = places.filter((p) => p.label.toLowerCase() === lower);
  if (exact.length === 1) return exact[0];
  if (places.length === 1) return places[0];
  throw new Error(
    places.length
      ? "Choose a matching location from the suggestions for “" + text + "”."
      : "No location found for “" + text + "”. Try a city or postal code.",
  );
}

function App() {
  const [form, setForm] = useState(initialForm),
    [mode, setMode] = useState("example"),
    [sourceMenu, setSourceMenu] = useState(false);
  const [trip, setTrip] = useState(null),
    [active, setActive] = useState(null),
    [dialog, setDialog] = useState(null),
    [focusPoint, setFocusPoint] = useState(null);
  const [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [progress, setProgress] = useState("Loading example trip");
  const ctl = useRef(null),
    sourceRef = useRef(null);
  async function run(current, requestedMode) {
    ctl.current?.abort();
    const controller = new AbortController();
    ctl.current = controller;
    setBusy(true);
    setError("");
    setProgress("Resolving locations");
    try {
      const [origin, destination] = await Promise.all([
        resolvePlace(current.origin, controller.signal),
        resolvePlace(current.destination, controller.signal),
      ]);
      const input = {
        origin,
        destination,
        departure: departureEpoch(current.date + "T" + current.time, origin.zone),
        weight: current.weight.trim() ? Number(current.weight.replaceAll(",", "")) : NaN,
        interval: current.interval,
        mode: examplePair(origin, destination) ? requestedMode : "live",
      };
      const result = await planTrip(input, { signal: controller.signal, progress: setProgress });
      if (controller.signal.aborted) return;
      setTrip(result);
      setMode(input.mode);
      setActive(result.recommended ?? result.routes[0].id);
      setFocusPoint(null);
      setForm((f) => ({
        ...f,
        origin: f.origin.text === current.origin.text ? field(origin) : f.origin,
        destination:
          f.destination.text === current.destination.text ? field(destination) : f.destination,
      }));
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || "Unable to compare routes. Try again.");
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        setProgress("");
      }
    }
  }
  useEffect(() => {
    run(form, "example");
    return () => ctl.current?.abort();
  }, []);
  useEffect(() => {
    if (!sourceMenu) return;
    const dismiss = (e) => {
      if (!sourceRef.current?.contains(e.target)) setSourceMenu(false);
    };
    const esc = (e) => {
      if (e.key === "Escape") setSourceMenu(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", esc);
    };
  }, [sourceMenu]);
  function chooseSource(value) {
    setSourceMenu(false);
    setMode(value);
    if (value === "example") {
      const next = { ...form, origin: field(DENVER), destination: field(SALT_LAKE) };
      setForm(next);
      run(next, value);
    } else run(form, "live");
  }
  const details = (id) => {
    setActive(id);
    setDialog({ type: "log", id });
  };
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#planner" aria-label="Haulcast route planner">
            <img src={assetPath("favicon.svg")} alt="" width="34" height="34" />
            Haulcast
          </a>
          <span className="nav-divider" />
          <nav aria-label="Main navigation">
            <a className="nav-active" href="#planner">
              <Route size={16} />
              Route planner
            </a>
            <button onClick={() => trip && details(active)} disabled={!trip}>
              <ListTree size={17} />
              Checkpoint log
            </button>
          </nav>
          <button className="guide-button" onClick={() => setDialog({ type: "guide" })}>
            <BookOpen size={16} />
            Risk guide
          </button>
        </div>
      </header>
      <main id="planner">
        <div className="page-title">
          <div>
            <h1>Route planner</h1>
            <p>Compare truck routes by weather risk, load weight, and travel time.</p>
          </div>
          <div className="source-control" ref={sourceRef}>
            <button
              className="source-button"
              aria-expanded={sourceMenu}
              onClick={() => setSourceMenu(!sourceMenu)}
            >
              {mode === "example" ? <FlaskConical size={15} /> : <Radio size={15} />}{" "}
              {mode === "example" ? "Sample trip" : "Live forecast"}
              <ChevronDown size={14} />
            </button>
            {sourceMenu && (
              <div className="source-menu">
                <button onClick={() => chooseSource("example")}>
                  <FlaskConical size={16} />
                  <span>
                    <b>Sample trip</b>
                    <small>Illustrative Rocky Mountain weather</small>
                  </span>
                  {mode === "example" && <Check size={15} />}
                </button>
                <button onClick={() => chooseSource("live")}>
                  <Radio size={16} />
                  <span>
                    <b>Live forecast</b>
                    <small>Fetch current provider forecasts</small>
                  </span>
                  {mode === "live" && <Check size={15} />}
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="workspace">
          <TripForm
            form={form}
            setForm={setForm}
            busy={busy}
            error={error}
            onSubmit={(e) => {
              e.preventDefault();
              run(form, mode);
            }}
          />
          <MapPanel trip={trip} active={active} onSelect={setActive} focusPoint={focusPoint} />
        </div>
        <div className="sr-only" role="status" aria-live="polite">
          {busy ? progress : trip ? "Comparison ready. " + trip.routes.length + " route options." : ""}
        </div>
        <RouteCards
          trip={trip}
          active={active}
          onSelect={setActive}
          onDetails={details}
          onGuide={() => setDialog({ type: "guide" })}
        />
        <footer className="page-footer">
          <span>
            <span className={"feed-dot" + (trip?.sample ? " sample" : "")} />
            {trip?.sample
              ? "Sample weather · Denver–Salt Lake City corridor"
              : trip
                ? "Live provider forecast"
                : "Loading trip"}
          </span>
          <button onClick={() => setDialog({ type: "sources" })}>
            <Layers size={13} />
            Data sources
          </button>
        </footer>
      </main>
      {dialog?.type === "guide" && <RiskGuide onClose={() => setDialog(null)} />}
      {dialog?.type === "log" && trip && (
        <CheckpointLog
          trip={trip}
          initial={dialog.id}
          onClose={() => setDialog(null)}
          onLocate={(route, index) => {
            setActive(route);
            setDialog(null);
            setFocusPoint({ route, index });
            document.querySelector(".map-card")?.scrollIntoView({ block: "center", behavior: "smooth" });
          }}
        />
      )}
      {dialog?.type === "sources" && (
        <Dialog title="Data sources" icon={<Layers size={19} />} onClose={() => setDialog(null)}>
          <h3>Routing and places</h3>
          <p>
            Valhalla uses OpenStreetMap roads and truck access rules. Open-Meteo geocoding resolves
            cities and postal codes. Travel times exclude driver breaks.
          </p>
          <h3>Weather</h3>
          <p>
            Live trips use Open-Meteo hourly sustained wind at 10 m, liquid rain plus showers, and
            snowfall depth. The sample trip uses recorded truck paths with illustrative weather.
          </p>
          <h3>Map</h3>
          <p>
            USGS topographic mapping covers the sample corridor. OpenStreetMap supplies street mapping
            for other trips and detailed zoom levels.
          </p>
          <div className="source-links">
            <a href="https://valhalla.github.io/valhalla/" target="_blank" rel="noreferrer">
              Valhalla
            </a>
            <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              OpenStreetMap
            </a>
            <a
              href="https://www.usgs.gov/programs/national-geospatial-program/national-map"
              target="_blank"
              rel="noreferrer"
            >
              USGS
            </a>
          </div>
        </Dialog>
      )}
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
