import { useRef, useState } from "react";
import type { Career } from "../../boundary/career";
import { aftermath, encounter } from "./encounters";
import { expression, heroLook, inKit } from "./hero";
import { errands, hosts, landmarks, tags } from "./landmarks";
import { useWardCamera } from "./useWardCamera";
import { useWardTour } from "./useWardTour";
import { ChalkArrow, WardTour } from "./WardTour";
import { WardIcon } from "./WardIcon";
import { days, faces, playerLabel, recruitment, stops, unavailable, venues, weekOf, type Stop, type Week } from "./week";
import "./ward.css";

const urgent: ReadonlySet<Stop> = new Set(["Treatment", "Recruit", "Crown"]);
const idle: ReadonlySet<Stop> = new Set(["Training", "Treatment"]);

function preferred(w: Week) {
  const open = stops.filter(stop => !unavailable(w, stop));
  return open.find(stop => urgent.has(stop)) ?? open[0] ?? "Crown";
}

function SheetTitle({ name, target }: { name: string; target: string }) {
  return <header><h2>{name}</h2><button aria-label="Close" popoverTarget={target} popoverTargetAction="hide"><WardIcon name="cross" /></button></header>;
}

function dayNote(w: Week, i: number) {
  const spent = w.calendar[i];
  if (spent) return tags[spent];
  if (i === w.day) return "Today";
  return i === 6 ? "Crown" : "Free";
}

function Calendar({ w, log }: { w: Week; log: string }) {
  const back = new Set(w.injured.values());
  return <>
    <button className="ward-clock" popoverTarget="ward-week" aria-label={"Calendar · " + String(days[w.day])}>
      <strong><WardIcon name="sun" />{days[w.day]}</strong>
      <span>{days.slice(0, 7).map((day, i) =>
        <i key={day} className={i === w.day ? "now" : ""} data-spent={i < w.day || undefined}>
          {i === 6 ? <WardIcon name="crown" /> : day.slice(0, 3)}
        </i>)}</span>
    </button>
    <section className="ward-sheet" id="ward-week" popover="auto">
      <SheetTitle name="Seven fit by Sunday" target="ward-week" />
      {days.slice(0, 7).map((day, i) => <div key={day} aria-current={i === w.day ? "date" : undefined}>
        <b>{day}</b>{back.has(i) && <WardIcon name="heal" />}<span>{dayNote(w, i)}</span>
      </div>)}
      {log && <p>{log}</p>}
      <p>{pressure(w)} · {w.drills} / 2 plays rehearsed</p>
    </section>
  </>;
}

const label = (w: Week, n: number) => playerLabel(w, n) ?? "";

function Portrait({ run, w, n }: { run: Career; w: Week; n: number }) {
  const actor = n === 1 ? heroLook(run).face : faces[n];
  if (n === 2 || w.locals.has(n) || actor === undefined) return <i>{label(w, n).slice(0, 1)}</i>;
  return <img alt="" draggable={false} src={n === 1 ? "/career/actor" + String(actor) + ".webp" : expression(actor, undefined, inKit(run, actor)).src} />;
}

function shirtState(w: Week, n: number) {
  const until = w.injured.get(n);
  if (w.missing.has(n)) return { mood: "gone", note: "Vacant" };
  if (!w.signed.includes(n)) return { mood: "open", note: "Open" };
  if (until !== undefined) return { mood: "hurt", note: "Back " + (days[until % 7] ?? "").slice(0, 3) };
  return { mood: "fit", note: label(w, n) };
}

function pressure(w: Week) {
  if (w.day >= 6) return "Kick-off at Crown";
  if (w.spare === 0) return "No spare days";
  return String(w.spare) + (w.spare === 1 ? " spare day" : " spare days");
}

interface District {
  w: Week;
  run: Career;
}

function Squad({ run, w }: District) {
  const shirts = [...w.signed, ...[1,2,3,4,5,6,7].filter(n => !w.signed.includes(n))];
  return <>
    <button className="ward-team" popoverTarget="ward-roster" aria-label="View squad">
      <span className="ward-count"><WardIcon name="shirt" />{w.fit.length} / 7 fit<span> by Sunday</span></span>
      <span className="ward-faces">{shirts.map(n => {
        const { mood, note } = shirtState(w, n);
        return <span key={n} className={"ward-face " + mood} title={note}>
          {mood === "open" || mood === "gone" ? <WardIcon name="plus" /> : <Portrait {...{ run, w, n }} />}
        </span>;
      })}</span>
    </button>
    <section className="ward-sheet" id="ward-roster" popover="auto">
      <SheetTitle name={run.club} target="ward-roster" />
      {shirts.map(n => {
        const { mood, note } = shirtState(w, n);
        return <div key={n}><b>#{n}　{mood !== "open" && label(w, n)}</b><span>{mood === "fit" ? "Fit" : note}</span></div>;
      })}
      <p>{7 - w.needed} signed · {w.fit.length} fit today</p>
    </section>
  </>;
}

interface Pin extends District {
  stop: Stop;
  pick: (stop: Stop) => void;
  chosen: boolean;
  lit: boolean | undefined;
}

function serviceIcon(stop: Stop) {
  if (stop === "Recruit") return "anchor";
  return stop === "Brass" ? "flag" : "heal";
}

function Marker({ run, w, stop, pick, chosen, lit }: Pin) {
  const locked = unavailable(w, stop);
  const host = stop === "Brass" ? undefined : hosts[stop];
  const symbol = serviceIcon(stop);
  const signed = w.calendar.some(day => day === stop && recruitment(day));
  return <button className="ward-pin" data-lit={lit} data-stop={stop} aria-label={venues[stop]} data-open={!locked} aria-expanded={chosen}
    onClick={() => { pick(stop); }}>
    {locked ? <WardIcon name={signed ? "tick" : "lock"} /> :
      <span className="ward-face">{host ? <Portrait n={host} {...{ run, w }} /> : <WardIcon name={symbol} />}</span>}
    {venues[stop]}
    {lit && <ChalkArrow />}
  </button>;
}

function unsafeDay(w: Week, stop: Stop) {
  return w.day < 6 && w.spare === 0 && idle.has(stop);
}

function Decision({ run, w, stop, visit, close }: District & { stop: Stop; visit: (stop: Stop) => void; close: () => void }) {
  const locked = unavailable(w, stop);
  const host = stop === "Brass" ? undefined : hosts[stop];
  const late = !locked && unsafeDay(w, stop);
  return <section className="ward-decision" data-stop={stop} aria-live="polite">
    {host && <div className="ward-guide"><Portrait n={host} {...{ run, w }} /></div>}
    <div>
      <h2>{venues[stop]}</h2>
      {!locked && <strong>{errands[stop]}{w.day < 6 && " · 1 day"}</strong>}
      <p>{locked || encounter(run, stop).task}</p>
      {late && <p className="ward-warn">This outing will make you miss registration.</p>}
    </div>
    {!locked && <button className="ward-go" aria-label={"Go to " + venues[stop]} onClick={() => { visit(stop); }}>Visit <WardIcon name="right" /></button>}
    <button className="ward-close" aria-label="Close location" onClick={close}><WardIcon name="cross" /></button>
  </section>;
}

type Camera = ReturnType<typeof useWardCamera>;

interface Tools {
  camera: Camera;
  w: Week;
  pick: (stop: Stop) => void;
  replay: () => void;
}

function MapTools({ camera, w, pick, replay }: Tools) {
  const list = useRef<HTMLElement>(null);
  return <div className="ward-tools">
    <button aria-label="Zoom out" disabled={camera.zoom <= 1} onClick={() => { camera.setZoom(camera.zoom - .5); }}><WardIcon name="minus" /></button>
    <button aria-label="Zoom in" disabled={camera.zoom >= 2} onClick={() => { camera.setZoom(camera.zoom + .5); }}><WardIcon name="plus" /></button>
    <button popoverTarget="ward-places" aria-label="Places"><WardIcon name="map" /><span>Places</span></button>
    <section className="ward-sheet" ref={list} id="ward-places" popover="auto">
      <SheetTitle name="Low Ward" target="ward-places" />
      <button className="ward-replay" onClick={() => { list.current?.hidePopover(); replay(); }}>
        <WardIcon name="map" /> Show Ash’s map tour
      </button>
      {stops.map(s => <button key={s} onClick={() => { list.current?.hidePopover(); pick(s); }}>
        <b>{venues[s]}</b><span>{errands[s]} {unavailable(w, s) && <WardIcon name="lock" />}</span>
      </button>)}
    </section>
  </div>;
}

export function WardMap({ uid, run, visit, recap }: { uid: string | null; run: Career; visit: (stop: Stop) => void; recap: boolean }) {
  const w = weekOf(run);
  const [chosen, choose] = useState<Stop>();
  const tour = useWardTour(uid, w.day);
  const home = preferred(w);
  const camera = useWardCamera(home, tour.step?.focus);
  function finish() {
    tour.dismiss();
    camera.aim(home);
  }
  function replay() {
    choose(undefined);
    camera.release();
    camera.setZoom(1);
    tour.setIndex(0);
  }
  function pick(stop: Stop) {
    tour.dismiss();
    camera.aim(stop);
    choose(stop);
  }
  function close() {
    if (tour.step) finish();
    else camera.release();
    choose(undefined);
  }
  const log = aftermath(run);
  return <div className="ward" data-tour={tour.step?.focus} onKeyDown={event => { if (event.key === "Escape") close(); }}>
    <div ref={camera.view} className="ward-scroll" {...camera.drag}>
      <div className="ward-map" data-base={camera.zoom === 1} style={{ width: "calc(var(--world) * " + String(camera.zoom) + ")" }}>
        <svg viewBox="0 0 1672 941" aria-hidden="true" onClick={close}>
          {stops.map(stop => <path key={stop} d={landmarks[stop]} data-lit={tour.highlights(stop)} data-open={!unavailable(w, stop)} data-selected={chosen === stop}
            onClick={e => { e.stopPropagation(); pick(stop); }} />)}
        </svg>
        {stops.map(stop => <Marker key={stop} {...{ stop, run, w, pick }} chosen={chosen === stop} lit={tour.highlights(stop)} />)}
      </div>
    </div>
    <div className="ward-title"><h1>Low Ward</h1><span>{pressure(w)}</span></div>
    <Calendar w={w} log={log} />
    <WardTour {...{ tour, finish }} kit={inKit(run, 14)} />
    {chosen && <Decision key={chosen} {...{ run, w, visit, close }} stop={chosen} />}
    {!chosen && !tour.step && <Squad {...{ run, w }} />}
    {recap && !chosen && !tour.step && log && <div className="ward-log" role="status">{log}</div>}
    <MapTools {...{ camera, w, pick, replay }} />
  </div>;
}
