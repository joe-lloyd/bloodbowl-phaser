import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { finalWhistle, type Career, type Result } from "../../boundary/career";
import { readDirection, saveDirection, parseDirection, type Cue, type Direction } from "../../boundary/direction";
import { ask } from "../components/menu/ask";
import { hooks, places } from "./atlas";
import { actorName, directed, original, ready, rehearsal, resolveCue, vignette } from "./direction";
import { entry, squads } from "./squad";
import { chapter } from "./story";
import { Backdrop, Stage } from "./Stage";
import { Inspector } from "./Inspector";
import { Fixture } from "./Fixture";
import { prepareDrive, type Drive } from "./drives";
import "./director.css";

interface Props { uid: string | null; hero: Career }

function useDraft({ hero, uid }: Props) {
  const [cut, set] = useState(() => readDirection(uid, hero.results.length, "draft") ?? original(hero));
  const [page, turn] = useState(0);
  const [notice, say] = useState("");
  const run = rehearsal(hero, cut.index);
  const cue = resolveCue(entry(cut.lines, page), chapter(run));
  function edit(patch: Partial<Direction>, at = page) {
    const next = { ...cut, ...patch };
    set(next);
    turn(at);
    say(saveDirection(uid, next, "draft") ? "Draft saved on device" : "Couldn’t save draft");
  }
  function change(patch: Partial<Cue>) {
    const next = { ...cue, ...patch, source: null };
    edit({ lines: cut.lines.map((l, i) => i === page ? next : l) });
  }
  function select(index: number) {
    set(readDirection(uid, index, "draft") ?? original(rehearsal(hero, index)));
    turn(0);
    say("");
  }
  function apply(version: "live" | "restore") {
    const done = version === "live" ? "Applied to Career on this device" : "Career uses the original";
    say(saveDirection(uid, cut, version) ? done : "Couldn’t update Career");
  }
  async function replace(next: Direction | null) {
    if (!next) {
      say("Choose a valid scene file for this chapter");
      return;
    }
    const sure = await ask({
      title: "Replace this draft?", body: "Your applied scene stays as it is.", yes: "Replace it", no: "Keep it",
    });
    if (sure) edit(next, 0);
  }
  return { cut, run, page, cue, notice, edit, change, select, apply, replace, turn };
}

type Draft = ReturnType<typeof useDraft>;

function Timeline({ cut, page, run, turn, edit, cue }: Draft) {
  function move(target: number) {
    const lines = [...cut.lines];
    lines.splice(target, 0, ...lines.splice(page, 1));
    edit({ lines }, target);
  }
  function insert() {
    const lines = [...cut.lines];
    const cast: Cue["cast"] = cue.cast.map(({ id, gesture }) => ({ id, gesture: gesture === "off" ? "off" : "talk" }));
    lines.splice(page + 1, 0, { ...cue, cast, text: "", answers: null, source: null });
    edit({ lines }, page + 1);
  }
  return <section className="ce-timeline">
    <div className="ce-strip">
      <b>{page + 1} / {cut.lines.length}</b>
      <button onClick={insert} disabled={cut.lines.length >= 100}>+ Line</button>
      <button disabled={page === 0} onClick={() => { move(page - 1); }} aria-label="Move line up">↑</button>
      <button disabled={page + 1 === cut.lines.length} onClick={() => { move(page + 1); }} aria-label="Move line down">↓</button>
      <button disabled={cut.lines.length === 1} onClick={() => {
        edit({ lines: cut.lines.filter((_, i) => i !== page) }, Math.min(page, cut.lines.length - 2));
      }}>Delete</button>
    </div>
    <div className="ce-lines">{directed(run, cut).words.map((l, i) =>
      <button key={i} aria-pressed={page === i} onClick={() => { turn(i); }}>
        <b>{i + 1}　{l.alias ?? actorName(l.speaker, run)}</b><span>{l.text || "…"}</span>
      </button>)}</div>
  </section>;
}

function Files({ run, replace, cut, apply }: Draft) {
  const sample = hooks[cut.index];
  const file = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(cut, null, 2));
  return <details className="ce-files">
    <summary>Scene options</summary>
    <div>
      {sample && <button onClick={() => { void replace(vignette(cut.index)); }}>Try “{sample[0]}”</button>}
      <button onClick={() => { void replace(original(run)); }}>Reset draft</button>
      <a href={file} download={"scene-" + String(cut.index + 1) + ".json"}>Export draft</a>
      <label>Import this chapter<input type="file" accept=".json" onChange={event => {
        const input = event.target;
        const chosen = input.files?.[0];
        input.value = "";
        if (chosen) void chosen.text().then(raw => replace(parseDirection(raw, cut.index))).catch(() => replace(null));
      }} /></label>
      <button onClick={() => { apply("restore"); }}>Use original in Career</button>
    </div>
  </details>;
}

function Toolbar({ draft, preview }: { draft: Draft; preview: () => void }) {
  const { run, cut, edit, notice, select, apply } = draft;
  const valid = ready(cut);
  return <header className="ce-header">
    <Link to="/career">← Career</Link>
    <select aria-label="Chapter" value={cut.index} onChange={e => { select(e.target.selectedIndex); }}>
      {Array.from({ length: finalWhistle + 1 }, (_, i) => <option key={i} value={i}>{chapter(rehearsal(run, i)).title}</option>)}
    </select>
    <input aria-label="Scene title" maxLength={64} value={cut.title} onChange={e => { edit({ title: e.target.value }); }} />
    <Files {...draft} />
    <button disabled={!valid} onClick={() => { apply("live"); }}>Apply to Career</button>
    <button className="cw-primary" disabled={!valid} onClick={preview}>▶ Playtest</button>
    <small role="status">{valid ? notice : "Fill in the title, lines and replies to play"}</small>
  </header>;
}

function Rehearse({ draft, close, start }: { draft: Draft; start: number; close: () => void }) {
  const { run, cut } = draft;
  const [page, turn] = useState(start);
  const [drive, play] = useState<Drive | null>(null);
  const [result, record] = useState<Result>();
  const complete = useCallback((score: Result) => { record(score); play(null); }, []);
  const scene = directed(run, cut);
  if (drive) return <>
    <Fixture {...{ drive, complete }} task={scene.task} />
    <button className="ce-stop" onClick={close}>Stop test</button>
  </>;
  const line = scene.words[page];
  return <main className="cw">
    <nav><button onClick={close}>← Editor</button>
      {scene.answers.length > 0 && <button onClick={() => { turn(scene.words.length); }}>Skip to drive</button>}</nav>
    <div className={line ? "cw-scene cw-reading" : "cw-scene"}>
      <Backdrop place={line?.place ?? draft.cue.place} />
      <div className="cw-place">{scene.title}</div>
      {line ? <Stage {...{ scene, run, page, turn }} report="" /> :
        <TestPlan draft={draft} result={result} play={play} close={close} />}
    </div>
  </main>;
}

function TestPlan({ draft, result, play, close }: {
  draft: Draft; result: Result | undefined; play: (drive: Drive) => void; close: () => void;
}) {
  const { run, cut } = draft;
  const scene = directed(run, cut);
  return <div className="cw-box ce-plan">
    <h2>{scene.task}</h2>
    <small>Playtest · Career progress stays unchanged</small>
    {result && <p>{({ us: "Drive won", them: "Drive lost", draw: "Draw" })[result.side]}
      {result.scorer && " · " + result.scorer}
      {result.objective && (result.objective.met ? " · Goal met" : " · Goal missed")}</p>}
    {scene.answers.map((answer, choice) => <button key={answer} onClick={() => {
      play(prepareDrive(run, choice, cut.challenge));
    }}>{answer} · {entry(squads(run, choice), 0).players.length} players →</button>)}
    <button onClick={close}>Back to editor</button>
  </div>;
}

export function Director(props: Props) {
  const draft = useDraft(props);
  const [testing, test] = useState<number>();
  const { cue, cut, run, page, edit, turn } = draft;
  if (testing !== undefined) return <Rehearse draft={draft} start={testing} close={() => { test(undefined); }} />;
  return <main className="cw ce">
    <Toolbar draft={draft} preview={() => { test(0); }} />
    <div className="ce-screen">
      <Backdrop place={cue.place} />
      <strong>{entry(places, cue.place)[0]}</strong>
      <Stage key={cut.index} canFinish={ready(cut)} scene={directed(run, cut)} run={run} page={page} report="" turn={i => {
        if (i < cut.lines.length) turn(i);
        else if (ready(cut)) test(i);
      }} />
    </div>
    <Timeline {...draft} />
    <Inspector {...draft} set={challenge => { edit({ challenge }); }} />
  </main>;
}
