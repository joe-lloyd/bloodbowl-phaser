import { useState } from "react";
import { finalWhistle, type Career } from "../../boundary/career";
import { fixtureFor, bonus } from "./tour";
import { gestures, goals, reactions, moods, type Mood, type Challenge, type Cue, type Direction } from "../../boundary/direction";
import { places, profiles } from "./atlas";
import { actorName, objective, vignette } from "./direction";
import { expression, hasMoods, heroLook, inKit } from "./hero";
import { entry, squads } from "./squad";
import { chapter, me, people } from "./story";

interface Edit {
  run: Career;
  cue: Cue;
  change: (patch: Partial<Cue>) => void;
}

const actors = [me, ...people.map((_, i) => i + 5)];

function portrait(id: number, run: Career) {
  return id === me ? "/career/actor" + String(heroLook(run).face) + ".webp" : expression(id, undefined, inKit(run, id)).src;
}

function MoodPicker({ actor, mood, set }: { actor: number; mood: Mood | undefined; set: (value: Mood | undefined) => void }) {
  if (!hasMoods(actor)) return null;
  return <label>Mood<select value={mood ?? ""} onChange={e => { set(moods.find(value => value === e.target.value)); }}>
    <option value="">Keep mood</option>
    <option value="neutral">Reset to neutral</option>
    <option value="quiet">Quiet</option>
    <option value="fired">Fired up</option>
  </select></label>;
}

function CastRows({ run, cue, change }: Edit) {
  function replace(index: number, id: number) {
    const before = entry(cue.cast, index);
    const cast = cue.cast.map((a, i) => i === index ? { ...a, id } : a);
    if (before.id === cue.speaker) change({ cast, speaker: id, alias: "" });
    else change({ cast });
  }
  function edit(id: number, patch: Partial<Cue["cast"][number]>) {
    change({ cast: cue.cast.map(a => a.id === id ? { ...a, ...patch } : a) });
  }
  function shift(i: number) {
    const cast = [...cue.cast];
    cast.splice(i - 1, 0, ...cast.splice(i, 1));
    change({ cast });
  }
  return <div className="ce-rows">
    {cue.cast.map(({ id, gesture, mood }, i) => <div key={id}>
      <button title="Make speaker" aria-label={"Speak as " + actorName(id, run)} aria-pressed={id === cue.speaker}
        disabled={gesture === "off"} onClick={() => { change({ speaker: id, alias: "" }); }}>
        <img alt="" src={portrait(id, run)} />
      </button>
      <select aria-label={"Actor " + String(i + 1)} value={id} onChange={e => { replace(i, Number(e.target.value)); }}>
        {actors.filter(n => n === id || cue.cast.every(a => a.id !== n)).map(n =>
          <option value={n} key={n}>{actorName(n, run)}</option>)}
      </select>
      <button aria-label="Move left" disabled={i === 0} onClick={() => { shift(i); }}>←</button>
      <button aria-label="Remove actor" disabled={id === cue.speaker} onClick={() => {
        change({ cast: cue.cast.filter(a => a.id !== id) });
      }}>×</button>
      <div className="ce-acting">
        <label>Reaction<select value={gesture} onChange={e => { edit(id, { gesture: entry(gestures, e.target.selectedIndex) }); }}>
          {gestures.map(g => <option disabled={g === "off" && id === cue.speaker} key={g}>{g}</option>)}
        </select></label>
        <MoodPicker actor={id} mood={mood} set={value => { edit(id, { mood: value }); }} />
      </div>
    </div>)}
  </div>;
}

function Replies({ cue, change }: Edit) {
  const { answers } = cue;
  function edit(i: number, patch: Partial<NonNullable<Cue["answers"]>[number]>) {
    change({ answers: answers?.map((a, j) => i === j ? { ...a, ...patch } : a) ?? null });
  }
  if (!answers) return <button onClick={() => { change({ answers: [
    { label: "Tell me more", reaction: "All right. Keep your voice down." },
    { label: "Let’s play", reaction: "Straight to business, then." },
  ] }); }}>+ Add two replies</button>;
  return <>
    {answers.map((a, i) => <div key={i}>
      <label>Reply {i + 1}<input maxLength={36} value={a.label} onChange={e => { edit(i, { label: e.target.value }); }} /></label>
      <label>Spoken reply<textarea maxLength={180} value={a.reaction} onChange={e => { edit(i, { reaction: e.target.value }); }} /></label>
      <div className="ce-acting">
        <label>Reaction<select value={a.tone ?? ""} onChange={e => { edit(i, { tone: reactions[e.target.selectedIndex - 1] }); }}>
          <option value="">talk</option>{reactions.map(t => <option key={t}>{t}</option>)}
        </select></label>
        <MoodPicker actor={cue.speaker} mood={a.mood} set={value => { edit(i, { mood: value }); }} />
      </div>
    </div>)}
    <button onClick={() => { change({ answers: null }); }}>Remove replies</button>
  </>;
}

function LineTools(props: Edit) {
  const { cue, change, run } = props;
  return <>
    <label>{actorName(cue.speaker, run)}’s line<textarea rows={3} maxLength={240} value={cue.text}
      onChange={e => { change({ text: e.target.value }); }} /></label>
    <label>Display name<input maxLength={32} placeholder={actorName(cue.speaker, run)}
      value={cue.alias} onChange={e => { change({ alias: e.target.value }); }} /></label>
    <small>Tap a portrait to choose who speaks. Add actors in Cast.</small>
    <CastRows {...props} />
    <Replies {...props} />
  </>;
}

function Profiles({ run, cue, change }: Edit) {
  const [picked, pick] = useState(cue.speaker);
  const [role, bio, hook] = entry(profiles, actors.indexOf(picked));
  const present = cue.cast.some(a => a.id === picked);
  return <>
    <div className="ce-portraits">{actors.map(id => <button key={id} aria-pressed={id === picked} onClick={() => { pick(id); }}>
      <img alt="" src={portrait(id, run)} />{actorName(id, run)}
    </button>)}</div>
    <h2>{actorName(picked, run)}</h2>
    <small>{role}</small><p>{bio}</p><blockquote>{hook}</blockquote>
    <button disabled={present || cue.cast.length >= 3} onClick={() => {
      change({ cast: [...cue.cast, { id: picked, gesture: "talk" }] });
    }}>{present ? "In this line" : "Add to line · " + String(cue.cast.length) + "/3"}</button>
  </>;
}

function MatchTools({ run, cut, set }: { run: Career; cut: Direction; set: (c: Challenge | null) => void }) {
  if (cut.index === finalWhistle) return <p>Full time ends the career. There’s no drive here.</p>;
  const c = cut.challenge;
  if (!c) return <>
    <blockquote>{chapter(run).task}</blockquote>
    <button onClick={() => {
      const game = fixtureFor(run);
      set(game ? { goal: game.carrier < 0 ? goals[2] : goals[0], number: 1, turns: game.turns, rerolls: bonus(run), call: "" }
        : vignette(cut.index).challenge);
    }}>Set a custom goal</button>
  </>;
  const [team] = squads(run, 0);
  return <>
    <label>Goal<select value={c.goal} onChange={e => { set({ ...c, goal: entry(goals, e.target.selectedIndex) }); }}>
      {goals.map(goal => <option key={goal}>{goal}</option>)}</select></label>
    {c.goal === "Score with a specific player" && <label>Shirt number<select value={c.number}
      onChange={e => { set({ ...c, number: Number(e.target.value) }); }}>
      {team.players.map(p => <option key={p.number} value={p.number}>#{p.number} · {p.playerName}</option>)}
    </select></label>}
    <label>Turns · {c.turns}<input type="range" min={1} max={6} value={c.turns} onChange={e => { set({ ...c, turns: e.target.valueAsNumber }); }} /></label>
    <label>Team re-rolls · {c.rerolls}<input type="range" min={0} max={5} value={c.rerolls} onChange={e => { set({ ...c, rerolls: e.target.valueAsNumber }); }} /></label>
    <label>Opening pitch line<input maxLength={64} value={c.call} placeholder="Use the usual call" onChange={e => { set({ ...c, call: e.target.value }); }} /></label>
    <blockquote>{objective(c)}</blockquote>
    <small>The whistle grades this goal separately. The score still decides the story. Tactics can change who wears a shirt.</small>
    <button onClick={() => { set(null); }}>Restore match rules</button>
  </>;
}

const tabs = ["Line", "Cast", "Places", "Match"] as const;

export function Inspector({ cut, set, ...props }: Edit & { cut: Direction; set: (c: Challenge | null) => void }) {
  const [tab, select] = useState<typeof tabs[number]>("Line");
  return <aside className="ce-inspector">
    <div className="ce-tabs">{tabs.map(t => <button key={t} aria-pressed={t === tab} onClick={() => { select(t); }}>{t}</button>)}</div>
    {tab === "Line" && <LineTools {...props} />}
    {tab === "Cast" && <Profiles {...props} />}
    {tab === "Match" && <MatchTools cut={cut} run={props.run} set={set} />}
    {tab === "Places" && places.map(([name, text], i) => <button key={name} className="ce-place" aria-pressed={props.cue.place === i}
      onClick={() => { props.change({ place: i }); }}>
      <img src={"/career/scene" + String(i) + ".webp"} alt="" /><span>{name}<em>{text}</em></span>
    </button>)}
  </aside>;
}
