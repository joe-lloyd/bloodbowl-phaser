import { GameConfig } from "../../config/GameConfig";
import { BRIBE_DECISION } from "../../game/inducements/bribes";
import { ARGUE_DECISION } from "../../game/operations/refereeCall";
import { DesperateMeasure } from "../../game/inducements/desperateMeasures";
import { Inducement } from "../../types/Inducements";
import type { Player } from "../../types/Player";
import { type Context } from "./activationContext";
import { type Activation } from "./activations";
import { type FieldPlayer, distance, standing } from "./board";
import { type PendingOf } from "./decisionPicks";
import { spottedChance, spottedPrice } from "./foulActivations";
import { healingReaction } from "./healingChoices";
import { holdWorth, laterUses, matchTurnsLeft } from "./playerWorth";
import { downWorth } from "./wizardChoices";

const ESPIONAGE_REROLLS = 2;

function foulTarget(
  c: Context,
  fouler: FieldPlayer,
  planned: Activation | undefined
): Player | undefined {
  if (planned?.intent.kind === "foul")
    return c.board.gs.getPlayerById(planned.intent.target.id);
  return c.board.theirs.find(
    (p) => !standing(p) && distance(p.gridPosition, fouler.gridPosition) === 1
  );
}

function grudgeMatch(
  c: Context,
  pending: PendingOf<"reaction">,
  planned: Activation | undefined
): boolean | null {
  const fouler = c.board.ours.find((p) => p.id === pending.playerId);
  const target = fouler && foulTarget(c, fouler, planned);
  if (!fouler || !target) return null;
  const at = fouler.gridPosition;
  const now =
    spottedChance({ c, fouler, target, at }) * spottedPrice(c, fouler);
  const hold = holdWorth({
    now,
    later: laterUses(c, fouler, (mate) => ({
      worth: spottedPrice(c, mate),
      rate: c.w.sendOffRate,
    })),
    turns: matchTurnsLeft(c.board),
    held: 1,
  });
  return now >= hold;
}

function espionage(c: Context): boolean {
  const { board, w } = c;
  const half = GameConfig.TURNS_PER_HALF;
  const bought = board.gs.getTeam(board.us)?.rerolls ?? 0;
  const covered = (turns: number, held: number) =>
    Math.min(ESPIONAGE_REROLLS, Math.max(0, turns - held));
  const reroll =
    w.turnoverRate *
    (w.turnoverBase + (w.turnoverPerPlayer * Math.max(0, board.ours.length - 1)) / 2);
  const now = covered(board.turnsLeft, board.rerolls) * reroll;
  const later = board.half2
    ? []
    : [{ worth: covered(half / 2, bought) * reroll, rate: w.turnoverRate }];
  return now >= holdWorth({ now, later, turns: half, held: 1 });
}

function bananaSkin(c: Context, pending: PendingOf<"reaction">): boolean | null {
  const mover = c.board.theirs.find((p) => p.id === pending.playerId);
  if (!mover) return null;
  const { w } = c;
  const now = downWorth(c, mover);
  const hold = holdWorth({
    now,
    later: [
      {
        worth: w.carrierKnockdown + w.stopScore * w.touchdown,
        rate: w.carrierThreatRate,
      },
    ],
    turns: matchTurnsLeft(c.board),
    held: 1,
  });
  return now >= hold;
}

export function oneOffReaction(
  c: Context,
  pending: PendingOf<"reaction">,
  planned: Activation | undefined
): boolean | null {
  switch (pending.skill) {
    case Inducement.SAWBONES:
    case BRIBE_DECISION:
      return healingReaction(c, pending);
    case ARGUE_DECISION:
      return true;
    case DesperateMeasure.GRUDGE_MATCH:
      return grudgeMatch(c, pending, planned);
    case DesperateMeasure.SPORTS_ESPIONAGE:
      return espionage(c);
    case DesperateMeasure.DISCARDED_BANANA_SKIN:
      return bananaSkin(c, pending);
    default:
      return null;
  }
}
