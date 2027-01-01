import type { CSSProperties, RefObject } from "react";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { kitOf } from "../../../game/presentation/kits";
import { artPositionOf } from "../../../game/presentation/playerArt";
import type { EventBus } from "../../../services/EventBus";
import { MatchRegistry } from "../../../services/MatchServices";
import type { Player } from "../../../types/Player";
import { PlayerPortrait } from "../common/PlayerPortrait";
import type { DiceView, Mark, Step } from "./actionSteps";
import { FlatDice } from "./BlockTray";
import { diceTrayStage, showingBlock, trayColors, trayWidth } from "./diceTrayStage";
import "./diceBox.css";

const COLUMNS = { phone: 5, desktop: 7 };
const FIGURE = { phone: 86, desktop: 172 };

function Sign({ mark }: { mark: Mark }) {
  if (mark === "none") return null;
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={mark === "made" ? "M2 8.5 6.5 13 14 3.5" : "M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5"} />
    </svg>
  );
}

function Figure({ player, size }: { player: Player; size: number }) {
  const { gameService } = MatchRegistry.getInstance();
  const team = gameService.getTeam(player.teamId);
  if (!team) return null;
  const roster = player.artRoster ?? team.rosterName;
  return (
    <div className="dice-box-figure" aria-hidden="true">
      <PlayerPortrait
        key={player.id}
        rosterName={roster}
        positionName={artPositionOf(player)}
        colors={kitOf(gameService.getTeams(), team.id)}
        appearance={appearanceOf(player, roster)}
        size={size}
      />
    </div>
  );
}

function LineScore({ steps }: { steps: Step[] }) {
  return (
    <ol className="dice-box-score" data-testid="dice-steps">
      {steps.map(({ column, tries }, index) => (
        <li key={tries[0].seq} aria-current={index === steps.length - 1 ? "step" : undefined}>
          <span>{column}</span>
          <b>
            {tries.map(({ seq, value, mark }) => (
              <i key={seq} data-mark={mark}>{value || "–"}</i>
            ))}
          </b>
        </li>
      ))}
    </ol>
  );
}

function Heading({ step }: { step: Step }) {
  const { title, need, note, tries } = step;
  const mark = tries.at(-1)?.mark ?? "none";
  return (
    <div className="dice-box-heading">
      <p data-testid="dice-title">{title}</p>
      {need !== undefined && (
        <strong key={mark} data-testid="dice-need" data-mark={mark}>
          {need}
          <Sign mark={mark} />
        </strong>
      )}
      {note !== undefined && <small>{note}</small>}
    </div>
  );
}

function spoken(step: Step): string {
  const { title, need, note, player, tries } = step;
  const words = [tries.length > 1 && "Re-roll", player?.playerName, title, need && `needs ${need}`, tries.at(-1)?.value, note];
  return words.filter(Boolean).join(", ");
}

function boxColors({ item, steps }: DiceView): string[] {
  const player = steps.at(-1)?.player;
  if (!player) return item ? trayColors(item) : [];
  const kit = kitOf(MatchRegistry.getInstance().gameService.getTeams(), player.teamId);
  return [`#${kit.primary.toString(16).padStart(6, "0")}`];
}

const wash = (degrees: number, color: string, reach: number) =>
  `linear-gradient(${String(degrees)}deg, ${color}6b, transparent ${String(reach)}%)`;

function boxStyle(view: DiceView): CSSProperties {
  const [ours = "#0c202e", theirs] = boxColors(view);
  if (theirs === undefined) return { borderLeftColor: ours, backgroundImage: wash(90, ours, 64) };
  return {
    borderLeftColor: ours,
    borderRight: `4px solid ${theirs}`,
    backgroundImage: `${wash(90, ours, 46)}, ${wash(270, theirs, 46)}`,
  };
}

interface DiceBoxProps {
  view: DiceView;
  host: RefObject<HTMLDivElement | null>;
  eventBus: EventBus;
  phone: boolean;
}

function Throw({ view, host, eventBus }: DiceBoxProps) {
  const { item, steps } = view;
  const [failed, ...others] = (steps.at(-1)?.tries ?? []).slice(0, -1).reverse();
  return (
    <div className="dice-box-throw">
      <div ref={host} data-testid="dice-tray-dice" className={showingBlock(item) ? "pointer-events-auto" : ""} />
      {failed?.value && <span className="dice-box-failed" data-tries={others.length + 1}>{failed.value}</span>}
      {item?.settled && item.failed !== undefined && <FlatDice roll={item} eventBus={eventBus} color={trayColors(item)[0] ?? ""} />}
    </div>
  );
}

function Roll({ step, phone }: { step: Step; phone: boolean }) {
  return (
    <>
      {step.tries.length > 1 && <span className="dice-box-again" data-testid="dice-again"><b>Re-roll</b></span>}
      <Heading step={step} />
      {step.player && <Figure player={step.player} size={phone ? FIGURE.phone : FIGURE.desktop} />}
    </>
  );
}

export function DiceBox(props: DiceBoxProps) {
  const { view, phone } = props;
  const step = view.steps.at(-1);
  const shown = view.steps.slice(phone ? -COLUMNS.phone : -COLUMNS.desktop);
  return (
    <>
      <p aria-live="polite" data-testid="dice-announcement" className="sr-only">
        {view.open && step && spoken(step)}
      </p>
      <div
        data-testid="dice-tray"
        data-hud-frame={phone ? undefined : "bottom"}
        aria-hidden={!view.open}
        data-dice={diceTrayStage(view.open ? view.item : null)}
        data-width={trayWidth(view.item)}
        data-figure={step?.player !== undefined}
        className={`dice-box ${phone ? "phone-dice" : "desk-dice"}`}
        style={boxStyle(view)}
      >
        {step && <Roll step={step} phone={phone} />}
        <Throw {...props} />
        {shown.length > 1 && <LineScore steps={shown} />}
      </div>
    </>
  );
}
