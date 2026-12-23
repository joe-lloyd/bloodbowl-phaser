import { useEffect, useRef, useState } from "react";
import { expression, facesLeft, heroArt, heroLook, inKit } from "./hero";
import type { Career } from "../../boundary/career";
import { songFor } from "../../data/songs";
import { CareerMotion } from "../components/common/GameUpdates";
import { goFullscreen, useFullscreenOffer } from "../components/hud/fullscreen";
import { SoundLevels } from "../components/hud/SoundToggle";
import { appSound } from "../sound/SoundManager";
import { useSoundSettings } from "../sound/useSoundSettings";
import { perform } from "./performance";
import { WardIcon } from "./WardIcon";
import { Dialogue } from "./Dialogue";
import { entry } from "./squad";
import { me, personName, type Scene } from "./story";

const themes = ["cathedral-end", "last-orders", "iron-drive", "low-tide-larceny", "low-tide-larceny", "hollow-moon", "tuskhold-march", "petal-slipstream"];

export function CareerSound({ chapter }: { chapter: number }) {
  const settings = useSoundSettings();
  const offerFullscreen = useFullscreenOffer();
  useEffect(() => {
    appSound.setScene("menu", songFor(entry(themes, chapter % themes.length)));
    return () => { appSound.setScene("silent"); };
  }, [chapter]);
  return <>
    <button popoverTarget="cw-mixer" aria-label="Settings" title="Settings">
      <WardIcon name="settings" /><span>Settings</span>
    </button>
    <div id="cw-mixer" popover="auto">
      {offerFullscreen && (
        <button type="button" popoverTarget="cw-mixer" popoverTargetAction="hide" onClick={() => { void goFullscreen(); }}>
          Full screen
        </button>
      )}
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
  finishLabel?: string;
  onReply?: (reply?: number) => void;
}

type Beat = Scene["words"][number];

function slotFor(person: number, line: Beat) {
  const cast = line.onStage.includes(person) ? line.onStage : line.cast;
  if (cast[0] === person) return "left";
  return cast.at(-1) === person ? "right" : "middle";
}

function Portraits({ line, run, page, answered }: { line: Beat; run: Career; page: number; answered: boolean }) {
  const hero = heroLook(run).face;
  const heroLeft = line.cast[0] === me;
  return line.cast.map(person => {
    const actor = person === me ? hero : person;
    const slot = slotFor(person, line);
    const art = expression(actor, line.moods[person], inKit(run, actor));
    const lookLeft = slot === "right" || (slot === "middle" && heroLeft);
    return <div key={actor} className="cw-actor" data-slot={slot} data-actor={actor}
      data-flip={lookLeft !== facesLeft.has(actor)} data-speaking={person === line.speaker}
      data-alternate={art.alternate} data-pose={line.poses[person]} data-facing={lookLeft ? "left" : "right"}>
      <Body src={person === me ? heroArt(run, line.place) : art.src} beat={answered && person === line.speaker ? "reply" : page} pose={line.poses[person]} speaking={person === line.speaker} />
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

const reactions = {
  talk: [{ translate: "-50% -2.4%", offset: .36 }, { translate: "-50% .3%", offset: .78 }],
  hop: [{ translate: "-50% -4%", offset: .35 }, { translate: "-50% .6%", offset: .7 }],
  nod: [{ translate: "-50% 1.8%", rotate: "var(--tilt)", offset: .45 }],
  startle: [{ translate: "-50% -1.6%", rotate: "calc(-1 * var(--tilt))", offset: .28 }, { rotate: "calc(.4 * var(--tilt))", offset: .66 }],
  lean: [{ rotate: "var(--tilt)", offset: .45 }],
  sink: [{ translate: "-50% 3%", offset: .52 }],
};

function Body({ src, beat, pose, speaking }: { src: string; beat: number | "reply"; pose: Beat["poses"][number]; speaking: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const action = pose ?? (speaking ? "talk" : undefined);
    if (!action || action === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = ref.current?.animate([{}, ...reactions[action], {}], {
      duration: action === "talk" ? 300 : 460, delay: 50, easing: "ease-in-out",
    });
    return () => { animation?.cancel(); };
  }, [beat, pose, speaking]);
  return <img ref={ref} alt="" draggable="false" src={src} />;
}

function useReplies(page: number) {
  const [choices, pick] = useState<number[]>([]);
  function respond(index?: number) {
    const next = choices.slice(0, page);
    if (index !== undefined) next[page] = index;
    pick(next);
  }
  return { choices, respond };
}

export function Stage(props: Props) {
  const { scene, run, page, report } = props;
  const { stage, go } = useSceneTurn(props);
  const { choices, respond } = useReplies(page);
  if (!scene.words[page]) return null;
  const { line, answered } = perform(scene.words, page, choices);
  const { speaker, text, place, alias } = line;
  const name = alias ?? (speaker === me ? run.name : personName(speaker));
  const slot = slotFor(speaker, line);
  const next = scene.words[page + 1];
  let label = "Next";
  if (!next) label = props.finishLabel ?? (scene.answers.length > 0 ? "Game plan" : "Results");
  else if (next.place !== place) label = "To " + entry(destinations, next.place);
  return <>
    {report && <div className="cw-report">{report}</div>}
    <div ref={stage} className="cw-stage" key={place} aria-hidden="true"
      data-count={line.onStage.length} data-hero-left={line.cast[0] === me}>
      <Portraits line={line} run={run} page={page} answered={answered} />
    </div>
    <div className="cw-dialog">
      <div className="cw-name" key={slot} data-slot={slot}>
        <h2>{name}</h2>
      </div>
      <Dialogue disabled={!next && props.canFinish === false} {...{ text, page, label, go, answered }}
        respond={index => { respond(index); props.onReply?.(index); }} replies={line.replies} />
    </div>
  </>;
}
