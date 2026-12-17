import { useEffect, useRef, useState, type RefObject } from "react";
import { expression, facesLeft, heroLook } from "./hero";
import type { Career } from "../../boundary/career";
import { songFor } from "../../data/songs";
import { CareerMotion } from "../components/common/GameUpdates";
import { SoundLevels } from "../components/hud/SoundToggle";
import { appSound } from "../sound/SoundManager";
import { useSoundSettings } from "../sound/useSoundSettings";
import { entry } from "./squad";
import { me, people, type Scene } from "./story";

const themes = ["cathedral-end", "last-orders", "iron-drive", "low-tide-larceny", "low-tide-larceny", "hollow-moon", "tuskhold-march", "petal-slipstream"];

export function CareerSound({ chapter }: { chapter: number }) {
  const settings = useSoundSettings();
  useEffect(() => {
    appSound.setScene("menu", songFor(entry(themes, chapter % themes.length)));
    return () => { appSound.setScene("silent"); };
  }, [chapter]);
  return <>
    <button popoverTarget="cw-mixer" aria-label="Settings">
      Settings
    </button>
    <div id="cw-mixer" popover="auto">
      <CareerMotion />
      <label><input type="checkbox" checked={settings.muted}
        onChange={event => { settings.setMuted(event.target.checked); }} /> Mute sound</label>
      <SoundLevels settings={settings} />
    </div>
  </>;
}

export function Backdrop({ place }: { place: number }) {
  return <div className="cw-view" aria-hidden="true">
    <img alt="" key={place} src={"/career/scene" + String(place) + ".webp"} />
  </div>;
}

const destinations = ["the trial", "the pub", "the sluice", "the pitch", "the market", "the changing room", "Low Ward", "the docks", "Frostgate", "the Cup"];

interface Props {
  scene: Scene;
  run: Career;
  page: number;
  turn: (page: number) => void;
  report: string;
  canFinish?: boolean;
}

type Beat = Scene["words"][number];

function slotFor(person: number, line: Beat) {
  const cast = line.onStage.includes(person) ? line.onStage : line.cast;
  if (cast[0] === person) return "left";
  return cast.at(-1) === person ? "right" : "middle";
}

function Portraits({ line, hero }: { line: Beat; hero: number }) {
  const heroLeft = line.cast[0] === me;
  return line.cast.map(person => {
    const actor = person === me ? hero : person;
    const slot = slotFor(person, line);
    const art = expression(actor, line.poses[person]);
    const lookLeft = slot === "right" || (slot === "middle" && heroLeft);
    return <div key={actor} className="cw-actor" data-slot={slot} data-actor={actor}
      data-flip={lookLeft !== facesLeft.has(actor)} data-speaking={person === line.speaker}
      data-alternate={art.alternate} data-pose={line.poses[person]} data-facing={lookLeft ? "left" : "right"}>
      <img key={art.src} alt="" draggable="false" src={art.src} />
    </div>;
  });
}

function useSceneTurn({ scene, page, turn }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  function go(target: number) {
    const node = stage.current;
    if (node && node.getAnimations().length > 0) return;
    const moving = scene.words[target]?.place !== scene.words[page]?.place;
    if (!node || !moving || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      turn(target);
      return;
    }
    const exit = node.animate([{ opacity: 0, transform: "translateY(4%)" }],
      { duration: 180, easing: "ease-in", fill: "forwards" });
    exit.onfinish = () => { if (node === stage.current) turn(target); };
  }
  return { stage, go };
}

const bob = [{ translate: "-50% 0" }, { translate: "-50% -1.6%" }, { translate: "-50% 0" }];

function useTalkBob(stage: RefObject<HTMLDivElement | null>, line: Beat) {
  useEffect(() => {
    if (line.poses[line.speaker] || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const body = stage.current?.querySelector(':scope [data-speaking="true"] img');
    body?.animate(bob, { duration: 340, delay: 90, easing: "ease-in-out" });
  }, [stage, line]);
}

function useReaction(line: Beat, page: number) {
  const [picked, pick] = useState<{ page: number; index: number }>();
  const answer = picked?.page === page ? line.replies?.[picked.index] : undefined;
  const poses = answer?.tone ? { ...line.poses, [line.speaker]: answer.tone } : line.poses;
  function respond(index?: number) {
    pick(index === undefined ? undefined : { page, index });
  }
  return { line: answer ? { ...line, text: answer.reaction, poses } : line, respond, answered: Boolean(answer) };
}

export function Stage(props: Props) {
  const { scene, run, page, report } = props;
  const { stage, go } = useSceneTurn(props);
  const { line, respond, answered } = useReaction(entry(scene.words, page), page);
  useTalkBob(stage, line);
  const { speaker, text, place, alias } = line;
  const name = alias ?? (speaker === me ? run.name : entry(people, speaker - 5));
  const slot = slotFor(speaker, line);
  const next = scene.words[page + 1];
  let label = "Next";
  if (!next) label = scene.answers.length > 0 ? "Game plan" : "Results";
  else if (next.place !== place) label = "To " + entry(destinations, next.place);
  return <>
    {report && <div className="cw-report">{report}</div>}
    <div ref={stage} className="cw-stage" key={place} aria-hidden="true"
      data-count={line.onStage.length} data-hero-left={line.cast[0] === me}>
      <Portraits line={line} hero={heroLook(run).face} />
    </div>
    <div className="cw-dialog">
      <div className="cw-name" key={slot} data-slot={slot}>
        <h2>{name}</h2>
      </div>
      <Dialogue disabled={!next && props.canFinish === false} {...{ text, page, label, go, respond, answered }} replies={line.replies} />
    </div>
  </>;
}

interface DialogueProps {
  disabled: boolean;
  respond: (index?: number) => void;
  answered: boolean;
  replies: Beat["replies"];
  text: string;
  page: number;
  label: string;
  go: (target: number) => void;
}

function Dialogue({ disabled, replies, text, page, label, go, respond, answered }: DialogueProps) {
  return <>
    <p aria-live="polite">{text}</p>
    <div className="cw-controls">
      <button disabled={page === 0 && !answered} onClick={() => {
        if (answered) respond();
        else go(page - 1);
      }}>← Back</button>
      {replies && !answered ? replies.map(({ label: option }, i) =>
        <button key={i} onClick={() => { respond(i); }}>{option}</button>)
        : <button disabled={disabled} className="cw-primary" onClick={() => { respond(); go(page + 1); }}>{label} →</button>}
    </div>
  </>;
}
