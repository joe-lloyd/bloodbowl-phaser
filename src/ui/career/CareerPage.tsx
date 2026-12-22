import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { origins, talents, type Career, type Result } from "../../boundary/career";
import { RosterName } from "../../types/Team";
import { findRosterName, getRosterByRosterName, getSecretRosterNames, getStandardRosterNames } from "../../data/RosterTemplates";
import { type Drive, prepareDrive } from "./drives";
import { heroLook } from "./hero";
import { Fixture } from "./Fixture";
import { entry, recruit, squads } from "./squad";
import { chapter, tally } from "./story";
import { report } from "./debriefs";
import { Backdrop, CareerSound, Stage } from "./Stage";
import { useAuth } from "../hooks/useAuth";
import { useCareerBook } from "./useCareerBook";
import { fallen } from "../../boundary/careerBook";
import { Memorial, SaveBook } from "./SaveBook";
import { Director } from "./Director";
import { places } from "./atlas";
import { cup, fixtureFor, hazard, type TourFixture } from "./tour";
import { directed, driveTask } from "./direction";
import { readDirection, type Direction } from "../../boundary/direction";
import { WardIcon } from "./WardIcon";
import { Ward } from "./Ward";
import { fatal, spend, venues, recruitment } from "./week";
import { ActTwoHub, ActTwoMatch, BeginActTwo, type ActTwoOuting } from "./act2";
import "./career.css";

const groups = new Map<string, readonly Career["crew"][]>();
for (const name of getStandardRosterNames()) {
  const league = getRosterByRosterName(name).leagues[0] ?? "Independent";
  groups.set(league, [...(groups.get(league) ?? []), name]);
}
groups.set("Secret League", getSecretRosterNames());
const initial: Career = {
  origin: "Human", gender: "Male", talent: "Dodge", crew: RosterName.HUMAN,
  name: "Renn", club: "Low Ward Rags", results: [],
};

function Builder({ start, uid }: { start: (run: Career) => void; uid: string | null }) {
  const [custom] = useState(() => [1,2,3,4,5,6].some(i => readDirection(uid, i, "live")));
  const [linear, select] = useState(false);
  const [hero, setHero] = useState(initial);
  const { crew, origin, talent, name, club } = hero;
  const hires = recruit(crew);
  const { face } = heroLook(hero);
  return <div className="cw-builder">
    <Backdrop place={6} />
    <div className="cw-preview" aria-hidden="true">
      <img key={face} data-actor={face} alt="" src={"/career/actor" + String(face) + ".webp"} />
    </div>
    <form className="cw-box" onSubmit={event => {
      event.preventDefault();
      start({ ...hero, ...(!linear && { week: { days: [] } }), name: name.trim(), club: club.trim() });
    }}>
      <h1>The Eighth Shirt</h1>
      <p>Seven by Sunday · One last trial with the rent money.</p>
      <div className="cw-picks" role="group" aria-label="Choose your player">
        {origins.map(role => <div key={role} className="cw-origin">
          <span>{role === "Necromancer" ? <>Necro&shy;mancer</> : role}</span>
          {(["Male", "Female"] as const).map(gender => {
            const actor = heroLook({ origin: role, gender }).face;
            return <button type="button" key={gender} aria-label={gender + " " + role}
              aria-pressed={face === actor} onClick={() => { setHero({ ...hero, origin: role, gender }); }}>
              <img alt="" data-actor={actor} src={"/career/actor" + String(actor) + ".webp"} />
            </button>;
          })}
        </div>)}
      </div>
      <div className="cw-choice" aria-live="polite">{hero.gender} {origin}</div>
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
      <p>Reserve pool · {hires.positionName} · Movement {hires.stats.MA} · Strength {hires.stats.ST}</p>
      {custom && <p><label><input type="checkbox" checked={linear} onChange={e => { select(e.target.checked); }} /> Use my edited Act I scenes on the original route</label></p>}
      <button className="cw-primary" disabled={!name.trim() || !club.trim()}>Begin Act I →</button>
    </form>
  </div>;
}

function matchRecord(run: Career, i: number) {
  const guest = run.week?.days.filter(recruitment)[i - 1];
  const title = guest ? venues[guest] : chapter({ ...run, results: run.results.slice(0, i) }).title;
  const pair = (!run.week && i === 3) || i === 5;
  const score = tally(run.results.slice(0, i + (pair ? 2 : 1)), i).score;
  return <p key={i} className="cw-row">{title}<strong>{score}</strong></p>;
}

function RecordBook({ run, checkpoint }: { run: Career; checkpoint: (next: Career) => void }) {
  return <div className="cw-box">
    <h1>Coach {run.name}</h1>
    <p>{run.club} · {chapter(run).task}</p>
    {run.results.map((_, i) => (run.week !== undefined || i !== 4) && i !== 6 && matchRecord(run, i))}
    <p>Inside the coat · {run.results.flatMap(r => r.dead.map(d => d.name)).join(", ") || "No names stitched yet"}</p>
    <Link className="cw-primary" to="/">Finish career</Link>
    <BeginActTwo run={run} checkpoint={checkpoint} />
  </div>;
}

interface StoryProps {
  cut: Direction | null;
  run: Career;
  play: (drive: Drive) => void;
}

function Story({ run, play, cut, checkpoint }: StoryProps & { checkpoint: (next: Career) => void }) {
  const scene = directed(run, cut);
  const [page, turn] = useState(0);
  const line = scene.words[page];
  const place = (line ?? entry(scene.words, scene.words.length - 1)).place;
  const previous = place === scene.words[0]?.place ? run.results.at(-1) : undefined;
  return <div className={line ? "cw-scene cw-reading" : "cw-scene"}>
    <Backdrop place={place} />
    <div className="cw-place">{scene.title}　/　{places[place]?.[0]}</div>
    <Stage {...{ scene, run, page, turn }} report={previous ? report(previous, run.results.length === 1) : ""} />
    {!line && (scene.answers.length === 0 ? <RecordBook run={run} checkpoint={checkpoint} /> : <Brief cut={cut} run={run} play={play} back={() => { turn(page - 1); }} />)}
  </div>;
}

const rules = [
  "You control all three triallists. A Kit touchdown earns a re-roll on the fish market return drive.",
  "A win earns a sewer re-roll. If the ball is loose at time, Nell keeps the shirts.",
  "Sticky sludge helps pickups. Avoid the pits. Score with #5 to earn a market re-roll.",
  "Walter (#1) has Block and Guard. He leaves before your return drive.",
  "Both drives count. Win the market purse for a re-roll in the final drive.",
  "Crown run your trial play in reverse. Ash takes over at half-time if you start.",
  "Both drives count. A win sends you to the city, a draw to a play-in and a loss to the coast.",
];

function Tactics({ game, talent }: { game: TourFixture; talent: Career["talent"] }) {
  const extra = hazard(game);
  return <>
    <p>{game.carrier < 0 ? "They start with the ball. Pick a guard." : "Your carrier gets " + talent + "."}</p>
    {extra && <strong>{extra.rule}</strong>}
  </>;
}

function trialRule(run: Career) {
  return run.week ? "Control all three triallists. Kit’s touchdown earns a re-roll on Sunday’s final drive." : entry(rules, run.results.length);
}

function Brief({ run, play, back, cut }: StoryProps & { back: () => void }) {
  const { task, answers } = directed(run, cut);
  const [choice, choose] = useState(0);
  const [team, away] = squads(run, choice);
  const game = fixtureFor(run);
  const returning = [4,6].includes(run.results.length);
  return <div className="cw-box cw-brief">
    <h2>{team.name} vs {away.name}</h2>
    {returning && <strong>First drive · {tally(run.results, run.results.length - 1).score}</strong>}
    {run.results.length >= 16 && <strong>Cup · {cup(run.results).score} · Three drives</strong>}
    <p>{task}</p>
    {game && <Tactics game={game} talent={run.talent} />}
    {answers.length > 1 && <div className="cw-row">{answers.map((answer, i) =>
      <button aria-pressed={choice === i} key={answer} onClick={() => { choose(i); }}>{answer}</button>)}</div>}
    <details>
      <summary>Lineup &amp; rules</summary>
      <div className="cw-lineup">{team.players.map(p =>
        <span key={p.number}><b>#{p.number} {p.playerName}</b> {p.positionName}</span>)}</div>
      <p>{game ? "Score on attack or hold them out on defence to earn a re-roll next drive. Ash remembers whose calls you take." : trialRule(run)}</p>
      <p>Teal kit · No reserves. First touchdown ends the drive. Injuries cost a drive. Progress saves at each whistle. {game ? "You coach from the sideline." : "If your player dies, your career ends."}</p>
    </details>
    <div className="cw-row">
      <button onClick={back}>← Back</button>
      <button className="cw-primary" onClick={() => { play(prepareDrive(run, choice, cut?.challenge)); }}>Play drive →</button>
    </div>
  </div>;
}

interface SceneProps {
  uid: string | null;
  run: Career | null;
  checkpoint: (next: Career) => void;
  create: () => void;
  browse: () => void;
  play: StoryProps["play"];
  kickOff: (outing: ActTwoOuting) => void;
  whistle: boolean;
}

function CareerScene({ uid, run, checkpoint, create, browse, play, kickOff, whistle }: SceneProps) {
  if (!run) return <Builder uid={uid} start={checkpoint} />;
  if (run.actTwo) return <ActTwoHub uid={uid} run={run} two={run.actTwo} checkpoint={checkpoint} kickOff={kickOff} />;
  if (run.week && run.results.length > 0 && (run.results.length < 7 || fatal(run))) {
    return <Ward {...{ uid, run, checkpoint, play, browse, whistle }} />;
  }
  if (fallen(run)) return <Memorial run={run} load={checkpoint} create={create} browse={browse} />;
  return <Story cut={readDirection(uid, run.results.length, "live")} {...{ run, play, checkpoint }} />;
}

function CareerHeader({ run, library, browse }: Pick<SceneProps, "run" | "browse"> & { library: ReturnType<typeof useCareerBook> }) {
  return <nav>
    <Link to="/" title="Back to play"><WardIcon name="back" /><span>← Play</span></Link>
    <Link to="?director=1" title="Editor"><WardIcon name="edit" /><span>Editor</span></Link>
    <CareerSound chapter={run?.results.length ?? 0} />
    <button onClick={browse} title="Saves"><WardIcon name="save" /><span>Saves</span>{library.book.pending.length > 0 ? " ↑" : ""}</button>
  </nav>;
}

function Campaign({ uid }: { uid: string | null }) {
  const [params] = useSearchParams();
  const library = useCareerBook(uid);
  if (params.has("director")) return <Director uid={uid} hero={library.book.active ?? initial} />;
  return <PlayCareer uid={uid} library={library} />;
}

function useCareerRun(save: ReturnType<typeof useCareerBook>["save"], active: Career | null) {
  const [building, build] = useState(false);
  const [open, show] = useState(false);
  const [revision, reset] = useState(0);
  const [drive, setDrive] = useState<Drive | null>(null);
  const [league, kickOff] = useState<ActTwoOuting | null>(null);
  const [whistle, blow] = useState(false);
  const run = building ? null : active;
  const checkpoint = useCallback((next: Career) => {
    save(next);
    reset(n => n + 1);
    setDrive(null);
    kickOff(null);
    show(false);
    build(false);
    blow(false);
  }, [save]);
  const complete = useCallback((result: Result) => {
    if (!run) return;
    const current = drive?.stop ? spend(run, drive.stop) : run;
    checkpoint({ ...current, results: [...run.results, result] });
    blow(true);
  }, [run, drive, checkpoint]);
  return { run, open, show, build, revision, drive, setDrive, league, kickOff, whistle, checkpoint, complete };
}

function PlayCareer({ uid, library }: { uid: string | null; library: ReturnType<typeof useCareerBook> }) {
  const { book, save, sync } = library;
  const { run, open, show, build, revision, drive, setDrive, league, kickOff, whistle, checkpoint, complete } = useCareerRun(save, book.active);
  function browse() {
    show(true);
    sync();
  }
  function create() {
    show(false);
    build(true);
  }
  if (drive && run) return <Fixture task={drive.task ?? driveTask(run, drive.challenge)} {...{ drive, complete }} />;
  if (league && run?.actTwo) return <ActTwoMatch uid={uid} run={run} two={run.actTwo} finish={checkpoint} {...league} />;
  return <main className="cw">
    <div className="h-full" inert={open}>
      <CareerHeader {...{ run, library, browse }} />
      <CareerScene uid={uid} key={revision} {...{ run, checkpoint, create, browse, whistle }} play={setDrive} kickOff={kickOff} />
    </div>
    {open && <SaveBook library={library} account={Boolean(uid)} load={checkpoint} create={create} close={() => { show(false); }} />}
    {library.localError && <span className="cw-warning" role="alert">Device storage unavailable. Check your saves before leaving.</span>}
  </main>;
}

export default function CareerPage() {
  const { ready, user } = useAuth();
  if (!ready) return <main className="cw">Opening career…</main>;
  return <Campaign key={user?.uid ?? "guest"} uid={user?.uid ?? null} />;
}
