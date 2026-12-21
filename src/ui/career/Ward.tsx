import { useState } from "react";
import type { Career } from "../../boundary/career";
import { prepareOuting, type Drive } from "./drives";
import { debrief, report } from "./debriefs";
import { encounter, supper } from "./encounters";
import { Backdrop, Stage } from "./Stage";
import { kitFavour, tally, type Scene } from "./story";
import { fatal, matchShirts, playerLabel, rewind, spend, weekOf, type Stop } from "./week";
import { WardMap } from "./WardMap";

interface Props {
  run: Career;
  checkpoint: (next: Career) => void;
  play: (drive: Drive) => void;
  browse: () => void;
}

function endReason(run: Career) {
  const loss = fatal(run);
  if (loss) return loss.name + " died. The three who emptied the rent tin made a pact to finish together.";
  const w = weekOf(run);
  if (run.results.length === 6) return w.fit.length > 0 ? "" : "No one can take the field for the last drive.";
  if (w.spare < 0) return "There aren’t enough days left to sign seven players. Venn collects his bet.";
  if (w.day === 6 && w.fit.length < 7) return "The clerk needs seven fit players. Try saving Saturday for the infirmary.";
  return "";
}

function GameOver({ run, checkpoint, browse, reason }: Props & { reason: string }) {
  const retry = rewind(run);
  return <section className="cw-scene cw-brief">
    <Backdrop place={5} />
    <div className="cw-box">
      <h1>Game over</h1>
      <p>{reason}</p>
      <div className="cw-row">
        <button className="cw-primary" onClick={() => { checkpoint(retry); }}>{fatal(run) ? "Retry drive" : "Undo last outing"}</button>
        {run.results.length > 1 && <button onClick={() => { checkpoint({ ...run, results: run.results.slice(0, 1), week: { days: [] } }); }}>Restart week</button>}
        <button onClick={browse}>Load save</button>
      </div>
    </div>
  </section>;
}

const services: Partial<Record<Stop, string>> = { Training: "Train", Treatment: "Treat everyone", Recruit: "Sign a local" };

interface VisitProps extends Props {
  stop: Stop;
  back: () => void;
}

function Lineup({ run, stop, choice, choose }: { run: Career; stop: Stop; choice: number; choose: (i: number) => void }) {
  const w = weekOf(run);
  const last = run.results.length === 6;
  const shirts = matchShirts(w, stop);
  const rolls = stop === "Crown" ? w.drills + Number(last && kitFavour(run.results[0])) : Number(run.results.length === 1);
  return <>
    {last && <p>First drive · {tally(run.results, 5).score} · Choose your carrier</p>}
    <div className="cw-row">{shirts.map((n, i) => {
      const label = "#" + String(n) + " " + (n === 1 ? run.name : playerLabel(w, n) ?? "");
      return last ? <button key={n} aria-pressed={i === choice} onClick={() => { choose(i); }}>{label}</button> : <strong key={n}>{label}</strong>;
    })}</div>
    <p>{rolls} {rolls === 1 ? "re-roll" : "re-rolls"} · You, Ash and Minn must survive. {stop !== "Crown" && "Your guest signs at the whistle, win or lose. Injured players sit out two days."}</p>
  </>;
}

function Visit({ run, stop, back, checkpoint, play }: VisitProps) {
  const scene = encounter(run, stop);
  const [page, turn] = useState(0);
  const [choice, choose] = useState(0);
  const line = scene.words[page];
  const service = services[stop];
  function commit() {
    if (service) checkpoint(spend(run, stop));
    else play({ ...prepareOuting(run, stop, choice), task: scene.task });
  }
  return <section className={line ? "cw-scene cw-reading" : "cw-scene"}>
    <Backdrop place={scene.words[0]?.place ?? 6} />
    <div className="cw-place">{scene.title}</div>
    <Stage {...{ scene, run, page, turn }} report="" finishLabel={service ? "Review" : "Game plan"} />
    {!line && <div className="cw-box cw-brief">
      <h2>{scene.task}</h2>
      {!service && <Lineup {...{ run, stop, choice, choose }} />}
      <div className="cw-row">
        <button onClick={back}>← Map</button>
        <button className="cw-primary" onClick={commit}>{service ?? "Play drive"}{stop === "Crown" ? " →" : " · 1 day"}</button>
      </div>
    </div>}
  </section>;
}

interface TalkProps {
  run: Career;
  scene: Scene;
  report: string;
  finish: () => void;
  onReply?: (reply?: number) => void;
  finishLabel?: string;
}

export function Talk({ run, scene, report, finish, onReply, finishLabel = "Open map" }: TalkProps) {
  const [page, setPage] = useState(0);
  function turn(next: number) {
    if (scene.words[next]) setPage(next);
    else finish();
  }
  return <section className="cw-scene cw-reading">
    <Backdrop place={scene.words[page]?.place ?? 1} />
    <div className="cw-place">{scene.title}</div>
    <Stage {...{ scene, run, page, turn, report, finishLabel }} {...(onReply && { onReply })} />
  </section>;
}

function Supper({ run, checkpoint }: Props) {
  const [honest, admit] = useState(false);
  return <Talk run={run} scene={supper(run)} report="" finish={() => { checkpoint({ ...run, week: { days: [], honest } }); }}
    onReply={i => { admit(i === 1); }} />;
}

export function Ward(props: Props & { uid: string | null; whistle: boolean }) {
  const [stop, visit] = useState<Stop>();
  const [heard, hear] = useState(!props.whistle);
  const { run } = props;
  const reason = endReason(run);
  if (reason) return <GameOver {...props} reason={reason} />;
  if (run.week?.honest === undefined) return <Supper {...props} />;
  const scene = heard ? undefined : debrief(run);
  const result = run.results.at(-1);
  if (scene && result) return <Talk run={run} scene={scene} report={report(result, false)} finish={() => { hear(true); }} />;
  if (stop) return <Visit {...props} stop={stop} back={() => { visit(undefined); }} />;
  return <WardMap uid={props.uid} run={run} visit={visit} recap={!props.whistle} />;
}
