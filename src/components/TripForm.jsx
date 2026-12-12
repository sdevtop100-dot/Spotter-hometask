import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  CalendarDays,
  Check,
  Clock3,
  Flag,
  LocateFixed,
  MapPin,
  Route,
  Truck,
  Weight,
  LoaderCircle,
} from "lucide-react";
import { DENVER, SALT_LAKE, findPlaces } from "../lib/places.js";

function PlaceInput({ id, title, value, onChange, origin }) {
  const [open, setOpen] = useState(false),
    [items, setItems] = useState([]),
    [status, setStatus] = useState(""),
    [index, setIndex] = useState(-1);
  const wrap = useRef(null);
  useEffect(() => {
    if (!open || value.place || value.text.trim().length < 2) {
      setItems([]);
      setStatus("");
      return;
    }
    const ctl = new AbortController();
    const known = [DENVER, SALT_LAKE].filter((p) =>
      p.label.toLowerCase().startsWith(value.text.trim().toLowerCase()),
    );
    setItems(known);
    setStatus("Searching…");
    setIndex(-1);
    const timer = setTimeout(async () => {
      try {
        const results = await findPlaces(value.text, ctl.signal);
        const merged = [...known, ...results.filter((p) => !known.some((k) => k.label === p.label))];
        if (!ctl.signal.aborted) {
          setItems(merged);
          setStatus(merged.length ? "" : "No matching cities or postal codes.");
        }
      } catch {
        if (!ctl.signal.aborted)
          setStatus(known.length ? "" : "Place search is unavailable. Try again.");
      }
    }, 360);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [value, open]);
  function choose(p) {
    onChange({ text: p.label, place: p });
    setOpen(false);
    setIndex(-1);
  }
  return (
    <div
      className="place-field field"
      ref={wrap}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id}>{title}</label>
      <div className="input-shell">
        {origin ? (
          <LocateFixed className="origin-icon" size={17} />
        ) : (
          <Flag className="destination-icon" size={17} />
        )}
        <input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && !value.place && value.text.trim().length >= 2}
          aria-controls={id + "-list"}
          aria-activedescendant={index < 0 ? undefined : id + "-opt-" + index}
          autoComplete="off"
          placeholder="City or postal code"
          value={value.text}
          required
          maxLength={120}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange({ text: e.target.value, place: null });
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (!open || !items.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => (i + 1) % items.length);
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => (i - 1 + items.length) % items.length);
            }
            if (e.key === "Enter" && index >= 0) {
              e.preventDefault();
              choose(items[index]);
            }
          }}
        />
      </div>
      {open && !value.place && value.text.trim().length >= 2 && (
        <div className="place-menu" id={id + "-list"} role="listbox" aria-label={title + " suggestions"}>
          {items.map((p, i) => (
            <button
              id={id + "-opt-" + i}
              key={p.coord.join(",")}
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={i === index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
            >
              <MapPin size={15} />
              <span>
                <b>{p.label}</b>
                <small>
                  {p.region} · {p.country}
                </small>
              </span>
            </button>
          ))}
          {status && <small className="search-status">{status}</small>}
        </div>
      )}
    </div>
  );
}

export default function TripForm({ form, setForm, onSubmit, busy, error }) {
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const zone = form.origin.place?.zone;
  const dateForZone = form.date ? new Date(form.date + "T12:00Z") : new Date();
  const tz = zone
    ? new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
        .formatToParts(dateForZone)
        .find((p) => p.type === "timeZoneName")?.value
    : "Origin time";
  return (
    <section className="trip-card panel">
      <header className="section-head">
        <div className="section-icon">
          <Truck size={20} />
        </div>
        <h2>Trip details</h2>
      </header>
      <form onSubmit={onSubmit}>
        <div className="places">
          <PlaceInput
            id="origin"
            title="Origin"
            value={form.origin}
            onChange={(v) => change("origin", v)}
            origin
          />
          <button
            type="button"
            className="swap"
            aria-label="Swap origin and destination"
            onClick={() => setForm((f) => ({ ...f, origin: f.destination, destination: f.origin }))}
          >
            <ArrowDownUp size={14} />
          </button>
          <PlaceInput
            id="destination"
            title="Destination"
            value={form.destination}
            onChange={(v) => change("destination", v)}
          />
        </div>
        <div className="field">
          <div className="field-label">
            <label htmlFor="departure-date">Departure</label>
            <span>{tz}</span>
          </div>
          <div className="date-row">
            <div className="input-shell compact">
              <CalendarDays size={16} />
              <input
                aria-label="Departure date"
                id="departure-date"
                type="date"
                value={form.date}
                required
                onChange={(e) => change("date", e.target.value)}
              />
            </div>
            <div className="input-shell compact">
              <Clock3 size={15} />
              <input
                aria-label="Departure time"
                type="time"
                value={form.time}
                required
                onChange={(e) => change("time", e.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="field">
          <label htmlFor="weight">Load weight</label>
          <div className="input-shell">
            <Weight size={17} />
            <input
              id="weight"
              inputMode="decimal"
              maxLength={12}
              required
              value={form.weight}
              onChange={(e) => change("weight", e.target.value)}
              onBlur={() => {
                const n = Number(form.weight.replaceAll(",", ""));
                if (form.weight && Number.isFinite(n) && n >= 0)
                  change("weight", n.toLocaleString("en-US", { maximumFractionDigits: 2 }));
              }}
            />
            <span className="unit">lb</span>
          </div>
        </div>
        <fieldset className="spacing">
          <legend>Checkpoint spacing</legend>
          <div className="segments">
            {[10, 25, 50].map((n) => (
              <label key={n} className={form.interval === n ? "chosen" : ""}>
                <input
                  type="radio"
                  name="spacing"
                  value={n}
                  checked={form.interval === n}
                  onChange={() => change("interval", n)}
                />
                {form.interval === n && <Check size={14} />} {n} mi
              </label>
            ))}
          </div>
        </fieldset>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? <LoaderCircle className="spin" size={18} /> : <Route size={18} />}{" "}
          {busy ? "Comparing routes…" : "Compare routes"}
        </button>
      </form>
    </section>
  );
}
