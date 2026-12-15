import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { loadCareer, storeCareer, origins, talents, type Career, type Result } from "../../boundary/career";
import { RosterName } from "../../types/Team";
import { findRosterName, getRosterByRosterName, getSecretRosterNames, getStandardRosterNames } from "../../data/RosterTemplates";
import type { EventBus } from "../../services/EventBus";
import { type Drive, prepareDrive } from "./drives";
import { Fixture } from "./Fixture";
import { entry, recruit, squads } from "./squad";
import { chapter, tally } from "./story";
import "./career.css";

const people = ["Pip", "Coach Venn", "Nell", "Wick", "Kit Venn", "Big Walter", "The referee", "Alf · Kit man"];
const groups = new Map<string, readonly Career["crew"][]>();
for (const name of getStandardRosterNames()) {
  const league = getRosterByRosterName(name).leagues[0] ?? "Independent";
  groups.set(league, [...(groups.get(league) ?? []), name]);
}
groups.set("Secret League", getSecretRosterNames());
const places = ["Crown training ground", "The Bent Penny", "Sluice gates", "Crown Stadium", "Fish market", "Changing room", "Low Ward", "The docks"];

function Portrait({ face }: { face: number }) {
  const size = face < 9 ? 3 : 2;
  const cell = face < 9 ? face : face - 9;
  const file = face < 9 ? "cast" : "visitors";
  return <span aria-hidden="true" className="cw-face" style={{
    backgroundImage: "url(/career/" + file + ".jpg)",
    backgroundSize: String(size * 100) + "%",
    backgroundPosition: String(cell % size * 100 / (size - 1)) + "% " + String(Math.floor(cell / size) * 100 / (size - 1)) + "%",
  }} />;
}

function Backdrop({ place }: { place: number }) {
  return <div className="cw-view" aria-hidden="true">
    <img alt="" src={place < 4 ? "/career/ward.jpg" : "/career/port.jpg"}
      style={{ left: place % 2 ? "-100%" : 0, top: place % 4 >= 2 ? "-100%" : 0 }} />
  </div>;
}

const initial: Career = {
  origin: "Human", talent: "Dodge", crew: RosterName.HUMAN,
  name: "Renn", club: "Low Ward Rags", results: [],
};

function Builder({ start }: { start: (run: Career) => void }) {
  const [hero, setHero] = useState(initial);
  const { crew, origin, talent, name, club } = hero;
  const hires = recruit(crew);
  return <div className="cw-builder">
    <Backdrop place={6} />
    <form className="cw-box" onSubmit={event => {
      event.preventDefault();
      start({ ...hero, name: name.trim(), club: club.trim() });
    }}>
      <h1>The Eighth Shirt</h1>
      <p>Six years on the bench. One last trial.</p>
      <div className="cw-picks">{origins.map((role, i) =>
        <button type="button" key={role} aria-pressed={origin === role} onClick={() => { setHero({ ...hero, origin: role }); }}>
          <Portrait face={i} />{role}
        </button>)}</div>
      <div className="cw-fields">
        <label>Player name<input maxLength={20} value={name} onChange={e => { setHero({ ...hero, name: e.target.value }); }} /></label>
        <label>Club name<input maxLength={26} value={club} onChange={e => { setHero({ ...hero, club: e.target.value }); }} /></label>
        <label>Signature skill<select value={talent} onChange={e => {
          setHero({ ...hero, talent: entry(talents, e.target.selectedIndex) });
        }}>{talents.map(t => <option key={t}>{t}</option>)}</select></label>
        <label>Recruit from<select value={crew} onChange={e => {
          const selected = findRosterName(e.target.value);
          if (selected) setHero({ ...hero, crew: selected });
        }}>{[...groups].map(([group, list]) => <optgroup key={group} label={group}>
          {list.map(r => <option key={r}>{r}</option>)}
        </optgroup>)}</select></label>
      </div>
      <p>First hires · 2 × {hires.positionName} · Movement {hires.stats.MA} · Strength {hires.stats.ST}</p>
      <button className="cw-primary" disabled={!name.trim() || !club.trim()}>Begin Act I →</button>
    </form>
  </div>;
}

function RecordBook({ run }: { run: Career }) {
  return <div className="cw-box">
    <h1>Coach {run.name}</h1>
    <p>{run.club} · {chapter(run).task}</p>
    {[0,1,2,3,5].map(i => <p key={i} className="cw-row">
      {chapter({ ...run, results: run.results.slice(0,i) }).title}
      <strong>{tally(run.results.slice(0, i + (i < 3 ? 1 : 2)), i).score}</strong>
    </p>)}
    <p>Inside the coat · {run.results.flatMap(r => r.dead.map(d => d.name)).join(", ") || "No names stitched yet"}</p>
    <Link className="cw-primary" to="/">Finish Act I</Link>
  </div>;
}

function report(result: Result) {
  const side = { us: "Won", them: "Lost", draw: "Draw" };
  const notes = [side[result.side] + " · " + (result.scorer || "No touchdown") + " · Turns played " + String(result.turns)];
  for (const d of result.dead) notes.push(d.name + " died");
  for (const n of result.hurt) notes.push("#" + String(n) + " injured");
  return notes.join(" · ");
}

interface StoryProps {
  run: Career;
  play: (drive: Drive) => void;
}

function voice(run: Career, who: number) {
  if (who === -1) return [origins.indexOf(run.origin), run.name] as const;
  return [who, people[who - 5]] as const;
}

function Story({ run, play }: StoryProps) {
  const scene = chapter(run);
  const [page, turn] = useState(0);
  const previous = page === 0 ? run.results.at(-1) : undefined;
  const line = scene.words[page];
  const [who, text, place = scene.place] = line ?? [-1, ""];
  const [face, speaker] = voice(run, who);
  return <div className="cw-scene">
    <Backdrop place={place} />
    <div className="cw-place">{scene.title}　/　{places[place]}</div>
    {line && <div className="cw-dialog" key={page}>
      <Portrait face={face} />
      <div className="cw-speech" aria-live="polite">
        {previous && <small>{report(previous)}</small>}
        <h2>{speaker}</h2><p>{text}</p>
        <div className="cw-row">
          <button disabled={page === 0} onClick={() => { turn(page - 1); }}>← Back</button>
          <button className="cw-primary" onClick={() => { turn(page + 1); }}>Next →</button>
        </div>
      </div>
    </div>}
    {!line && (scene.answers.length === 0 ? <RecordBook run={run} /> : <Brief run={run} play={play} back={() => { turn(page - 1); }} />)}
  </div>;
}

function Brief({ run, play, back }: StoryProps & { back: () => void }) {
  const { task, answers } = chapter(run);
  const [choice, choose] = useState(0);
  const [team, away] = squads(run, choice);
  const returning = [4,6].includes(run.results.length);
  return <div className="cw-box">
    <h2>{team.name} vs {away.name}</h2>
    {returning && <strong>First drive · {tally(run.results, run.results.length - 1).score}</strong>}
    <p>{task}</p>
    {answers.length > 1 && <div className="cw-row">{answers.map((answer, i) =>
      <button aria-pressed={choice === i} key={answer} onClick={() => { choose(i); }}>{answer}</button>)}</div>}
    <div className="cw-lineup">{team.players.map(p =>
      <span key={p.number}><b>#{p.number} {p.playerName}</b> {p.positionName}</span>)}</div>
    <p>Teal kit · No reserves. First touchdown ends the drive. Injuries cost a drive and dead hires are replaced. This device saves at each whistle.</p>
    <div className="cw-row">
      <button onClick={back}>← Back</button>
      <button className="cw-primary" onClick={() => { play(prepareDrive(run, choice)); }}>Play drive →</button>
    </div>
  </div>;
}

export default function CareerPage({ eventBus }: { eventBus: EventBus }) {
  const [run, setRun] = useState(loadCareer);
  const [drive, setDrive] = useState<Drive | null>(null);
  const [failed, setFailed] = useState(false);
  const checkpoint = useCallback((next: Career | null) => {
    setFailed(!storeCareer(next));
    setRun(next);
    setDrive(null);
  }, []);
  const complete = useCallback((result: Result) => {
    if (run) checkpoint({ ...run, results: [...run.results, result] });
  }, [run, checkpoint]);
  if (drive && run) return <Fixture task={chapter(run).task} {...{ eventBus, drive, complete }} />;
  return <main className="cw">
    <nav><Link to="/">← Play</Link>
      {failed && <span role="alert">Storage unavailable. Progress only lasts here.</span>}
      {run && <button onClick={() => {
        if (confirm("Erase this career and start over?")) checkpoint(null);
      }}>New career</button>}
    </nav>
    {run ? <Story key={run.results.length} run={run} play={setDrive} /> : <Builder start={checkpoint} />}
  </main>;
}
