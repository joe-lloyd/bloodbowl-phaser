import { useState, type KeyboardEvent } from "react";
import type { Career } from "../../boundary/career";
import { aftermath, encounter } from "./encounters";
import { heroLook } from "./hero";
import { errands, hosts, landmarks, tags } from "./landmarks";
import { days, faces, playerLabel, stops, unavailable, venues, weekOf, type Stop, type Week } from "./week";
import "./ward.css";

const urgent: ReadonlySet<Stop> = new Set(["Treatment", "Recruit", "Crown"]);
const idle: ReadonlySet<Stop> = new Set(["Training", "Treatment"]);

function preferred(w: Week) {
  const open = stops.filter(stop => !unavailable(w, stop));
  return open.find(stop => urgent.has(stop)) ?? open[0] ?? "Crown";
}

function dayNote(w: Week, i: number) {
  const spent = w.calendar[i];
  if (spent) return tags[spent];
  if (i === w.day) return "Today";
  return i === 6 ? "Crown" : "Free";
}

function Calendar({ w }: { w: Week }) {
  const back = new Set(w.injured.values());
  return <ol className="ward-days">{days.slice(0, 7).map((day, i) =>
    <li key={day} className={i === w.day ? "now" : ""} data-back={back.has(i) || undefined}>
      <b>{day.slice(0, 3)}</b><span>{dayNote(w, i)}</span>
    </li>)}</ol>;
}

const label = (w: Week, n: number) => playerLabel(w, n) ?? "";

function Portrait({ run, w, n }: { run: Career; w: Week; n: number }) {
  const actor = n === 1 ? heroLook(run).face : faces[n];
  if (n === 2 || w.locals.has(n) || actor === undefined) return <i>{label(w, n).slice(0, 1)}</i>;
  return <img alt="" src={"/career/actor" + String(actor) + ".webp"} />;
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
  if (w.spare < 0) return "Fewer days than empty shirts";
  if (w.spare === 0) return "No spare days";
  return String(w.spare) + (w.spare === 1 ? " spare day" : " spare days");
}

function Squad({ run, w }: { run: Career; w: Week }) {
  const short = w.needed > 0 ? String(w.needed) + " more to sign." : "Every shirt is signed.";
  return <section className="ward-squad">
    <div className="cw-row">
      <h2>{w.signed.length - w.missing.size} / 7 signed</h2>
      <small className={w.spare > 0 ? "" : "tight"}>{pressure(w)}</small>
    </div>
    <ol>{[1, 2, 3, 4, 5, 6, 7].map(n => {
      const { mood, note } = shirtState(w, n);
      return <li key={n} className={mood} title={label(w, n) + " · " + note}>
        {mood === "open" ? <i>·</i> : <Portrait run={run} w={w} n={n} />}<b>{note}</b>
      </li>;
    })}</ol>
    <p>{w.fit.length} fit today. {short}</p>
  </section>;
}

function Landmark({ stop, open, chosen, pick }: { stop: Stop; open: boolean; chosen: boolean; pick: (stop: Stop) => void }) {
  function press(event: KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    pick(stop);
  }
  return <path d={landmarks[stop]} role="button" tabIndex={0} aria-label={venues[stop]} onKeyDown={press}
    className={(open ? "open" : "shut") + (chosen ? " chosen" : "")} onClick={() => { pick(stop); }}>
    <title>{venues[stop]}</title>
  </path>;
}

function Decision({ run, w, stop, visit }: { run: Career; w: Week; stop: Stop; visit: (stop: Stop) => void }) {
  const locked = unavailable(w, stop);
  const host = hosts[stop];
  const late = !locked && w.day < 6 && w.spare === 0 && idle.has(stop);
  return <section className="ward-decision cw-box">
    <div className="ward-host">
      {host === undefined ? null : <Portrait run={run} w={w} n={host} />}
      <div><h2>{venues[stop]}</h2><small>{errands[stop]}</small></div>
    </div>
    <p>{locked || encounter(run, stop).task}</p>
    {late ? <p className="ward-warn">This outing will make you miss registration.</p> : null}
    <button className="cw-primary" disabled={Boolean(locked)} onClick={() => { visit(stop); }}>Go to {venues[stop]} →</button>
  </section>;
}

export function WardMap({ run, visit }: { run: Career; visit: (stop: Stop) => void }) {
  const w = weekOf(run);
  const [chosen, choose] = useState<{ day: number; stop: Stop }>();
  const stop = chosen?.day === w.day ? chosen.stop : preferred(w);
  const pick = (next: Stop) => { choose({ day: w.day, stop: next }); };
  const log = aftermath(run);
  const order = [...stops].sort((a, b) => Number(!unavailable(w, a)) - Number(!unavailable(w, b)));
  return <div className="ward">
    <div className="cw-row"><h1>{days[w.day]} in Low Ward</h1><small>Seven fit by Sunday</small></div>
    <Calendar w={w} />
    <div className="ward-grid">
      <div>
        <div className="ward-map"><svg viewBox="0 0 1672 941" aria-label="Low Ward">{order.map(s =>
          <Landmark key={s} stop={s} open={!unavailable(w, s)} chosen={s === stop} pick={pick} />)}</svg></div>
        <div className="ward-places">{stops.map(s =>
          <button key={s} className={unavailable(w, s) ? "" : "open"} data-chosen={s === stop || undefined}
            onClick={() => { pick(s); }}>{venues[s]}</button>)}</div>
        {log ? <p className="ward-log">{log}</p> : null}
      </div>
      <div className="ward-side">
        <Squad run={run} w={w} />
        <Decision run={run} w={w} stop={stop} visit={visit} />
      </div>
    </div>
  </div>;
}
