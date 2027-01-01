import { type RefObject, useEffect, useState } from "react";
import type { EventBus } from "../../../services/EventBus";
import { MatchRegistry } from "../../../services/MatchServices";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { type Queued } from "./diceTrayController";
import { diceTrayStage, showingBlock, trayColor } from "./diceTrayStage";
import { type Step, type Try, useRollSteps, wordsMode } from "./rollWords";
import "./wordsTray.css";

const FACES: Record<number, string> = { 1: "☠", 2: "⚔", 3: "↑", 5: "!", 6: "✸" };
const MiniDie = ({ roll, old = false, block = false }: { roll: Try; old?: boolean; block?: boolean }) => (
  <>{roll.values.map((v, i) => <i key={i} className={`w-die ${roll.settled ? roll.mark : "rolling"} ${old ? "old" : ""}`}>{roll.settled ? (block ? FACES[v] : v) : ""}</i>)}</>
);

function Head({ step }: { step: Step }) {
  const now = step.tries.at(-1);
  const landed = now?.settled ? now.mark : "";
  return (
    <div className={`w-head ${landed}`}>
      <b>{(now?.settled && step.verdict) || step.word}</b>
      {step.need && <em>{step.need}{landed === "good" && step.word !== "Armour" ? " ✓" : landed === "bad" && step.word !== "Armour" ? " ✗" : ""}</em>}
    </div>
  );
}

function Face({ step }: { step: Step }) {
  const { player } = step;
  const team = player && MatchRegistry.getInstance().gameService.getTeam(player.teamId);
  return <div className="w-face">{player && team && <PlayerPortrait key={player.id} rosterName={team.rosterName} positionName={player.positionName} colors={team.colors} appearance={player.appearance} size={globalThis.innerWidth < 600 ? 84 : 150} />}</div>;
}

const List = ({ steps }: { steps: Step[] }) => (
  <ol className="w-steps">
    {steps.slice(-6).map((step, i, all) => (
      <li key={step.key + String(i)} className={i === all.length - 1 ? "now" : ""}>
        <span>{step.word}</span>
        <span className="w-tries">{step.tries.map((t, k) => <span key={t.seq}>{k > 0 && <u>↻</u>}<MiniDie roll={t} block={step.word === "Block"} /></span>)}</span>
      </li>
    ))}
  </ol>
);

export function WordsTray({ current, host, eventBus, phone }: { current: Queued | null; host: RefObject<HTMLDivElement | null>; eventBus: EventBus; phone: boolean }) {
  const { steps, asking } = useRollSteps(eventBus, current);
  const [gone, setGone] = useState(true);
  useEffect(() => {
    if (current || asking) { setGone(false); return; }
    const timer = setTimeout(() => { setGone(true); }, wordsMode === "steps" ? 2500 : 0);
    return () => { clearTimeout(timer); };
  }, [current, asking]);
  const step = steps.at(-1);
  const isOpen = current !== null || (!gone && step !== undefined);
  const again = (step?.tries.length ?? 0) > 1;
  const old = step?.tries.slice(0, -1) ?? [];
  return (
    <div
      data-testid="dice-tray" data-hud-frame={phone ? undefined : "bottom"} aria-hidden={!isOpen} data-dice={diceTrayStage(current)}
      className={`words-tray ${wordsMode} ${phone ? "phone-dice on-phone" : "on-desktop"} ${again ? "again" : ""} hud-slab pointer-events-none absolute z-[110] overflow-hidden transition-opacity duration-200 ${isOpen ? "opacity-100" : "opacity-0"}`}
      style={{ borderTop: `3px solid ${current ? trayColor(current) : "#2c3039"}` }}
    >
      {again && <div className="w-again">Re-roll</div>}
      {step && <Head step={step} />}
      <div className="w-body">
        {wordsMode === "face" && step && <Face step={step} />}
        <div className="w-dice">
          <div ref={host} data-testid="dice-tray-dice" className={`h-full w-full ${showingBlock(current) ? "pointer-events-auto" : ""}`} />
          {again && wordsMode !== "steps" && <div className="w-old">{old.map((t) => <MiniDie key={t.seq} roll={t} old />)}</div>}
        </div>
        {wordsMode === "steps" && <List steps={steps} />}
      </div>
    </div>
  );
}
