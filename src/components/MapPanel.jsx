import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Layers,
  LocateFixed,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Play,
  Pause,
  CloudSun,
  Map as MapIcon,
  Check,
  ChevronDown,
} from "lucide-react";
import { LEVELS, RISK_COLORS } from "../lib/risk.js";
import { assetPath, duration, timeText } from "../lib/places.js";
import { examplePair } from "../lib/planner.js";
import { pointAt } from "../lib/geometry.js";

export const ROUTE_COLORS = ["#187958", "#4272b1", "#945eaa"];
const terrainBounds = [
  [36.8, -116.3],
  [44, -100.9],
];
function node(tag, name, text) {
  const element = document.createElement(tag);
  if (name) element.className = name;
  if (text != null) element.textContent = text;
  return element;
}
function icon(element, cls, size, anchor) {
  return L.divIcon({ html: element, className: cls, iconSize: size, iconAnchor: anchor });
}

function showCheckpoint(map, trip, r, p) {
  const box = node("div", "point-popup");
  box.append(node("strong", "", r.name + " · Mile " + Math.round(p.mile)));
  box.append(
    node(
      "p",
      "popup-eta",
      "ETA " + timeText(p.eta, trip.origin.zone, { weekday: "short", timeZoneName: "short" }),
    ),
  );
  box.append(node("b", "popup-risk", p.risk < 0 ? "Forecast unavailable" : LEVELS[p.risk] + " risk"));
  const v = (n, d = 0) => (Number.isFinite(n) ? Number(n).toFixed(d) : "—");
  box.append(
    node("p", "", "Wind " + v(p.weather?.wind) + " mph · Rain " + v(p.weather?.rain, 2) + " in/hr"),
  );
  box.append(node("p", "", "Snow " + v(p.weather?.snow, 2) + " in/hr"));
  L.popup({ closeButton: true, maxWidth: 260, autoPanPadding: [40, 45] })
    .setLatLng(p.coord)
    .setContent(box)
    .openOn(map);
}

function routePopup(trip, route) {
  const box = node("div", "point-popup");
  box.append(
    node("strong", "", route.name + " · " + duration(route.seconds)),
    node(
      "p",
      "",
      Math.round(route.miles).toLocaleString() + " mi · " + route.checkpoints.length + " checkpoints",
    ),
    node(
      "p",
      "",
      Math.round(route.milesByRisk[3]) + " severe mi · " + Math.round(route.milesByRisk[2]) + " high mi",
    ),
    node(
      "p",
      "",
      "Arrival " +
        timeText(trip.departure + route.seconds * 1000, trip.destination.zone, {
          weekday: "short",
          timeZoneName: "short",
        }),
    ),
  );
  return box;
}

const HEAT_COLORS = [
  [101, 185, 137],
  [237, 205, 97],
  [247, 144, 75],
  [225, 81, 76],
  [141, 58, 98],
];
function HeatOverlay({ map, trip, hour, visible }) {
  const layer = useRef(null);
  const hourRef = useRef(hour);
  useEffect(() => {
    if (!map || !trip || !visible) return;
    const canvas = node("canvas", "forecast-canvas");
    canvas.setAttribute("aria-hidden", "true");
    map.getPane("forecast").append(canvas);
    let frame = 0,
      weights = null,
      width = 0,
      height = 0;
    function paint() {
      if (!weights) return;
      const ctx = canvas.getContext("2d"),
        image = ctx.createImageData(width, height);
      for (let i = 0; i < weights.length; i++) {
        const cell = weights[i];
        if (!cell) continue;
        let level = 0,
          sum = 0;
        for (const [j, w] of cell.neighbors) {
          const value = trip.heat[j].values[hourRef.current];
          if (value >= 0) {
            level += w * value;
            sum += w;
          }
        }
        if (!sum) continue;
        level = Math.min(4, level / sum);
        const lo = Math.floor(level),
          hi = Math.min(4, lo + 1),
          mix = level - lo;
        for (let c = 0; c < 3; c++)
          image.data[4 * i + c] = HEAT_COLORS[lo][c] * (1 - mix) + HEAT_COLORS[hi][c] * mix;
        image.data[4 * i + 3] = cell.alpha * Math.min(141, 32 + 42 * level);
      }
      ctx.putImageData(image, 0, 0);
    }
    function layout() {
      const size = map.getSize();
      width = Math.min(230, Math.ceil(size.x / 5));
      height = Math.max(1, Math.round((width * size.y) / size.x));
      if (!width || !height) return;
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = size.x + "px";
      canvas.style.height = size.y + "px";
      L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
      const scale = width / size.x;
      const centers = trip.heat.map((p) => map.latLngToContainerPoint(p.coord).multiplyBy(scale));
      const origin = trip.heat[0].coord;
      const basis = map.latLngToContainerPoint(origin);
      const delta = map
        .latLngToContainerPoint([origin[0] + trip.dy, origin[1] + trip.dx])
        .subtract(basis);
      const rx = Math.max(2, Math.abs(delta.x) * scale),
        ry = Math.max(2, Math.abs(delta.y) * scale);
      weights = Array(width * height);
      // Precompute local interpolation weights once per viewport. Slider frames only recolor the grid.
      const bins = Array.from({ length: width * height }, () => []);
      centers.forEach((p, j) => {
        for (
          let y = Math.max(0, Math.floor(p.y - ry * 1.65));
          y <= Math.min(height - 1, Math.ceil(p.y + ry * 1.65));
          y++
        ) {
          for (
            let x = Math.max(0, Math.floor(p.x - rx * 1.65));
            x <= Math.min(width - 1, Math.ceil(p.x + rx * 1.65));
            x++
          ) {
            const d = ((p.x - x) / rx) ** 2 + ((p.y - y) / ry) ** 2;
            if (d < 2.72) bins[y * width + x].push([j, d]);
          }
        }
      });
      bins.forEach((items, i) => {
        if (!items.length) return;
        const nearest = Math.min(...items.map((item) => item[1]));
        weights[i] = {
          alpha: Math.max(0, Math.min(1, (2.72 - nearest) / 1.8)),
          neighbors: items.map(([j, d]) => [j, 1 / (0.045 + d) ** 1.55]),
        };
      });
      paint();
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    }
    layer.current = paint;
    map.on("moveend zoomend resize", schedule);
    schedule();
    return () => {
      layer.current = null;
      cancelAnimationFrame(frame);
      map.off("moveend zoomend resize", schedule);
      canvas.remove();
    };
  }, [map, trip, visible]);
  useEffect(() => {
    hourRef.current = hour;
    layer.current?.();
  }, [hour]);
  return null;
}

export default function MapPanel({ trip, active, onSelect, focusPoint }) {
  const container = useRef(null),
    shell = useRef(null),
    bounds = useRef(null),
    selectRef = useRef(onSelect);
  const [map, setMap] = useState(null),
    [hour, setHour] = useState(0),
    [play, setPlay] = useState(false);
  const [heat, setHeat] = useState(true),
    [points, setPoints] = useState(true),
    [layers, setLayers] = useState(false);
  const [full, setFull] = useState(false);
  selectRef.current = onSelect;
  useEffect(() => {
    const m = L.map(container.current, {
      zoomControl: false,
      attributionControl: true,
      zoomSnap: 0.1,
      zoomDelta: 0.6,
      minZoom: 2,
      maxZoom: 18,
      scrollWheelZoom: false,
      preferCanvas: true,
    });
    m.attributionControl.setPrefix(false);
    m.createPane("forecast").style.zIndex = 350;
    m.getPane("forecast").style.pointerEvents = "none";
    m.setView([40.3, -108.4], 6);
    setMap(m);
    const observer = new ResizeObserver(() => m.invalidateSize({ pan: false }));
    observer.observe(container.current);
    const fullscreen = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", fullscreen);
      m.remove();
    };
  }, []);
  useEffect(() => {
    if (!map || !trip) return;
    const region = examplePair(trip.origin, trip.destination);
    const group = L.layerGroup().addTo(map);
    const addStreets = () =>
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
        className: "street-tiles",
      }).addTo(group);
    let street = null;
    if (region) {
      L.imageOverlay(assetPath("example/rockies.jpg"), terrainBounds, {
        pane: "tilePane",
        className: "terrain-image",
        attribution:
          'Terrain: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noreferrer">USGS</a>',
      }).addTo(group);
    } else street = addStreets();
    const updateBase = () => {
      if (!region) return;
      const needsStreet = map.getZoom() > 8 || !L.latLngBounds(terrainBounds).contains(map.getBounds());
      if (needsStreet && !street) street = addStreets();
      if (!needsStreet && street) {
        group.removeLayer(street);
        street = null;
      }
    };
    bounds.current = L.latLngBounds(trip.routes.flatMap((r) => r.coords));
    map.fitBounds(bounds.current, {
      paddingTopLeft: [60, 58],
      paddingBottomRight: [65, 54],
      animate: false,
      maxZoom: 14,
    });
    updateBase();
    map.on("moveend", updateBase);
    setHour(0);
    setPlay(false);
    return () => {
      map.off("moveend", updateBase);
      group.remove();
    };
  }, [map, trip]);

  useEffect(() => {
    if (!map || !trip) return;
    const group = L.layerGroup().addTo(map);
    const ordered = trip.routes
      .map((r, i) => ({ r, i }))
      .sort((a, b) => Number(a.r.id === active) - Number(b.r.id === active));
    for (const { r, i } of ordered) {
      const color = ROUTE_COLORS[i],
        selected = r.id === active;
      L.polyline(r.coords, {
        color: "white",
        weight: selected ? 7 : 6,
        opacity: 0.94,
        interactive: false,
      }).addTo(group);
      const path = L.polyline(r.coords, {
        color,
        weight: selected ? 4.7 : 3.5,
        opacity: 0.96,
        smoothFactor: 1,
      }).addTo(group);
      const showRoute = (event) => {
        selectRef.current(r.id);
        L.popup({ maxWidth: 270 }).setLatLng(event.latlng).setContent(routePopup(trip, r)).openOn(map);
      };
      path.on("click", showRoute);
      if (points) {
        for (const p of r.checkpoints.slice(1, -1)) {
          const marker = L.circleMarker(p.coord, {
            radius: selected ? 3.5 : 2.9,
            color: color,
            weight: 1.55,
            fillColor: p.risk < 0 ? "#a4a9ab" : p.risk === 0 ? "white" : RISK_COLORS[p.risk],
            fillOpacity: 1,
          }).addTo(group);
          marker.on("click", () => showCheckpoint(map, trip, r, p));
        }
      }
      const label = node("button", "highway-label", r.name);
      label.type = "button";
      label.style.setProperty("--route", color);
      label.setAttribute("aria-label", "Show " + r.name + " route summary");
      const at = pointAt(r, r.miles * (i === 0 ? 0.52 : i === 1 ? 0.59 : 0.5)).coord;
      const marker = L.marker(at, {
        icon: icon(label, "road-marker", null, [0, 8]),
        keyboard: true,
      }).addTo(group);
      marker.on("click", showRoute);
    }
    for (const [place, letter] of [
      [trip.origin, "A"],
      [trip.destination, "B"],
    ]) {
      const side =
        place.coord[1] < (trip.origin.coord[1] + trip.destination.coord[1]) / 2 ? " west" : " east";
      const wrap = node("div", "endpoint-pin " + (letter === "A" ? "origin" : "destination") + side);
      wrap.append(node("span", "pin-letter", letter), node("span", "endpoint-name", place.name));
      const r = trip.routes.find((r) => r.id === active) ?? trip.routes[0],
        cp = letter === "A" ? r.checkpoints[0] : r.checkpoints.at(-1);
      const marker = L.marker(cp.coord, {
        zIndexOffset: 1000,
        icon: icon(wrap, "endpoint-marker", null, [11, 12]),
        title: place.label,
      }).addTo(group);
      marker.on("click", () => showCheckpoint(map, trip, r, cp));
    }
    return () => group.remove();
  }, [map, trip, active, points]);
  useEffect(() => {
    if (!map || !trip || !focusPoint) return;
    const r = trip.routes.find((item) => item.id === focusPoint.route);
    const p = r?.checkpoints[focusPoint.index];
    if (p) {
      map.setView(p.coord, Math.max(map.getZoom(), 7.4), { animate: false });
      showCheckpoint(map, trip, r, p);
    }
  }, [map, trip, focusPoint]);
  useEffect(() => {
    if (!play) return;
    const timer = setInterval(() => setHour((h) => Math.min(h + 1, 48)), 650);
    return () => clearInterval(timer);
  }, [play]);
  useEffect(() => {
    if (hour >= 48) setPlay(false);
  }, [hour]);
  const fit = () =>
    bounds.current &&
    map.fitBounds(bounds.current, {
      paddingTopLeft: [60, 58],
      paddingBottomRight: [65, 54],
      maxZoom: 14,
    });
  const toggleFull = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await shell.current?.requestFullscreen?.();
  };
  return (
    <section
      className="map-card panel"
      ref={shell}
      aria-label="Interactive route map and weather forecast"
    >
      <div className="map-view">
        <div
          ref={container}
          className="leaflet-host"
          aria-label="Truck routes and weather checkpoints"
        />
        <HeatOverlay map={map} trip={trip} hour={hour} visible={heat} />
        <div className="map-heading">
          <MapIcon size={16} /> Route map
        </div>
        <div className="map-layers">
          <button className="float-button" aria-expanded={layers} onClick={() => setLayers(!layers)}>
            <Layers size={15} />
            Layers
            <ChevronDown size={13} />
          </button>
          {layers && (
            <div className="layer-menu">
              <button aria-pressed={heat} onClick={() => setHeat(!heat)}>
                <i className={heat ? "tick on" : "tick"}>{heat && <Check size={12} />}</i>Forecast
                heatmap
              </button>
              <button aria-pressed={points} onClick={() => setPoints(!points)}>
                <i className={points ? "tick on" : "tick"}>{points && <Check size={12} />}</i>Checkpoints
              </button>
            </div>
          )}
        </div>
        <div className="map-buttons">
          <button aria-label="Zoom in" onClick={() => map?.zoomIn()}>
            <Plus size={18} />
          </button>
          <button aria-label="Zoom out" onClick={() => map?.zoomOut()}>
            <Minus size={18} />
          </button>
          <button aria-label="Fit all routes" onClick={fit}>
            <LocateFixed size={17} />
          </button>
          <button aria-label="Toggle fullscreen map" onClick={toggleFull}>
            {full ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </div>
        {heat && (
          <div className="map-legend">
            <span>Weather risk</span>
            <i />
            <span className="legend-ends">
              Low <b>Severe+</b>
            </span>
          </div>
        )}
      </div>
      <div className="timeline">
        <div className="timeline-title">
          <span>
            <CloudSun size={20} />
            Weather forecast
          </span>
          <output>+{hour} h</output>
          <small>
            {trip
              ? timeText(trip.departure + hour * 3600000, trip.origin.zone, {
                  weekday: "short",
                  timeZoneName: "short",
                })
              : "—"}
          </small>
        </div>
        <div className="timeline-row">
          <button
            className="play-btn"
            aria-label={play ? "Pause forecast" : "Play forecast"}
            onClick={() => {
              setHeat(true);
              if (hour === 48) setHour(0);
              setPlay(!play);
            }}
          >
            {play ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          </button>
          <div className="slider-wrap">
            <input
              type="range"
              min="0"
              max="48"
              step="1"
              value={hour}
              aria-label="Forecast hours after departure"
              aria-valuetext={hour + " hours after departure"}
              style={{ "--progress": (hour / 48) * 100 + "%" }}
              onChange={(e) => {
                setPlay(false);
                setHeat(true);
                setHour(+e.target.value);
              }}
            />
            <div className="slider-ticks">
              {["0 h", "+12 h", "+24 h", "+36 h", "+48 h"].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
