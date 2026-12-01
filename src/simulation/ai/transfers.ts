import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  key,
  onPitch,
  projectBoard,
  standing,
} from "./board";
import { catchTarget, pickupTarget } from "../../game/rules/rollPreview";
import { DIRS } from "../../game/operations/throwInTemplate";
import { SkillType, hasSkill } from "../../types/Skills";
import { safePassHolds } from "../../game/skills/rules/SafePassRule";
import {
  type Chance,
  type Outcome,
  type RollTarget,
  d6,
  sequenceOutcome,
  withReroll,
} from "./chance";
import type { Route } from "./routes";
import type { Context } from "./activationContext";
import { canReach, finalBallLoss, replyMatters } from "./latePlans";

export interface TransferChanceArgs {
  c: Context;
  carrier: Player;
  mate: Player;
  approach: Route | null;
  transfer: readonly RollTarget[];
  catchRoll: number;
  finish?: Route | null;
}

type Stages = Parameters<typeof sequenceOutcome>[0];

const outcomeOf = (c: Context, stages: Stages): Outcome =>
  sequenceOutcome(stages, c.teamReroll, (player, skill) =>
    c.board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
  );

function transferOutcome({
  c,
  carrier,
  mate,
  approach,
  transfer,
  catchRoll,
  finish = null,
}: TransferChanceArgs): Outcome {
  return outcomeOf(c, [
    { player: carrier, rolls: [...(approach?.rolls ?? []), ...transfer] },
    {
      player: mate,
      rolls: [{ kind: "catch", target: catchRoll }, ...(finish?.rolls ?? [])],
    },
  ]);
}

export const transferChance = (args: TransferChanceArgs): Chance =>
  transferOutcome(args).success;

export interface Spill {
  carrier: Player;
  from: Square;
  to: Square;
  fell: Chance;
  fumbled: Chance;
  missed: Chance;
  intercepted: Chance;
  held: Chance;
}

const FAILING_FACES = [1, 2, 3, 4, 5] as const;

export function fumbleShare(thrower: Player, target: number): number {
  const misses = FAILING_FACES.filter(
    (face) => face < target && !safePassHolds(thrower, face)
  );
  const fumbles = misses.filter(
    (face) => face === 1 || face <= target - thrower.stats.PA + 1
  );
  return misses.length === 0 ? 0 : fumbles.length / misses.length;
}

export function spillOf(
  args: TransferChanceArgs,
  fumbles: number,
  notIntercepted: Chance
): Spill {
  const { c, carrier, mate, approach, transfer } = args;
  const steps = approach?.rolls ?? [];
  const moved = outcomeOf(c, [{ player: carrier, rolls: steps }]).success;
  const thrown = outcomeOf(c, [
    { player: carrier, rolls: [...steps, ...transfer] },
  ]);
  const reached = transferChance(args);
  const badThrow = moved - thrown.success - thrown.held;
  return {
    carrier,
    from: approach?.to ?? carrier.gridPosition,
    to: mate.gridPosition,
    fell: 1 - moved,
    fumbled: badThrow * fumbles,
    missed: badThrow * (1 - fumbles) + thrown.success - reached,
    intercepted: reached * (1 - notIntercepted),
    held: thrown.held,
  };
}

function rerolled(player: Player, skill: SkillType, chance: Chance): Chance {
  return hasSkill(player.skills, skill) ? withReroll(chance) : chance;
}

function pickupChance(board: Board, opponent: Player, at: Square): Chance {
  const there = { ...opponent, gridPosition: at };
  const state = board.gs.getState();
  const chance = d6(pickupTarget(there, at, board.ours, state));
  const teamReroll =
    board.gs.getRerollArbiter().teamRerollsLeftFor(opponent.teamId) > 0;
  return teamReroll
    ? withReroll(chance)
    : rerolled(opponent, SkillType.SURE_HANDS, chance);
}

function reachedBy(board: Board, at: Square): Chance {
  let best = 0;
  for (const opponent of board.theirs)
    if (canReach(opponent, at))
      best = Math.max(best, pickupChance(board, opponent, at));
  return best;
}

function keptBy(board: Board, at: Square): Chance {
  const under = board.occupant[key(at)];
  if (under?.teamId !== board.us || !standing(under)) return 0;
  const state = board.gs.getState();
  const chance = d6(catchTarget(under, board.theirs, state, "handoff"));
  return rerolled(under, SkillType.CATCH, chance);
}

function looseChance(board: Board, from: Square): Chance {
  let sum = 0;
  for (const way of DIRS) {
    const at = { x: from.x + way.x, y: from.y + way.y };
    sum += onPitch(at)
      ? (1 - keptBy(board, at)) * reachedBy(board, at)
      : reachedBy(board, from);
  }
  return sum / DIRS.length;
}

const flatLoss = (c: Context, carrier: Player): number =>
  c.board.turnsLeft > 0
    ? c.w.ballLoss
    : finalBallLoss(c, carrier.gridPosition, c.w.ballLoss);

function dropLoss(c: Context, spill: Spill): number {
  const { board, w } = c;
  if (board.turnsLeft === 0 && !replyMatters(c)) return 0;
  const { carrier, from, to, fumbled, missed, intercepted } = spill;
  const after = projectBoard(board, [{ player: carrier, at: from }]);
  const bounced = (share: Chance, at: Square) =>
    share > 0 ? share * looseChance(after, at) : 0;
  const landed = bounced(fumbled, from) + bounced(missed, to) + intercepted;
  const dropped = fumbled + missed + intercepted;
  return (
    w.transferLoss * dropped * flatLoss(c, carrier) +
    (1 - w.transferLoss) * landed * w.ballLoss
  );
}

interface TransferOutcome {
  scoring: boolean;
  chance: Chance;
  reach: Chance;
  escape: number;
  progress: number;
  spill: Spill;
}

export function transferValue(c: Context, outcome: TransferOutcome): number {
  const { board, w } = c;
  const { scoring, chance, reach, escape, progress, spill } = outcome;
  const last = board.turnsLeft === 0;
  const gain = scoring ? w.touchdown + escape : progress;
  const lost = 1 - chance - spill.held;
  const fell = spill.fell + reach - chance;
  const fallLoss = (last ? 0 : w.ownDown) + flatLoss(c, spill.carrier);
  return (
    chance * gain -
    lost * (last ? 0 : c.turnover) -
    fell * fallLoss -
    dropLoss(c, spill)
  );
}
