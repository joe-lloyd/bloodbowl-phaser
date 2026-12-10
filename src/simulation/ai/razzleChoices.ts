import { razzleDazzleAllows } from "../../game/rules/actionAvailability";
import { PlayerStatus } from "../../types/Player";
import { type ActionType } from "../../types/events";
import { type Candidate } from "../candidates";
import { type Activation, activations } from "./activations";
import { type Board, type BoardMove, projectBoard } from "./board";
import { holdWorth, matchTurnsLeft } from "./playerWorth";
import { type Weights } from "./weights";

const DECLARE = "declare-action";

interface RazzleArgs {
  board: Board;
  w: Weights;
  candidates: readonly Candidate[];
  pick: { activation: Activation; index: number };
}

function afterFirst(board: Board, first: Activation): Board {
  const { player, intent } = first;
  const moves: BoardMove[] = [];
  const end = "route" in intent ? intent.route?.to : undefined;
  if (end) moves.push({ player, at: end });
  if ("target" in intent && !end)
    moves.push({
      player: { ...intent.target, status: PlayerStatus.PRONE },
      at: intent.target.gridPosition,
    });
  return projectBoard(board, moves);
}

function secondActions(
  candidates: readonly Candidate[],
  first: Activation
): Set<ActionType> {
  const out = new Set<ActionType>();
  for (const candidate of candidates) {
    const command = candidate.commands[0];
    if (
      command.type === DECLARE &&
      command.playerId === first.player.id &&
      razzleDazzleAllows(first.action, command.action)
    )
      out.add(command.action);
  }
  return out;
}

function secondWorth({ board, w, candidates, pick }: RazzleArgs): number {
  const first = pick.activation;
  const allowed = secondActions(candidates, first);
  if (allowed.size === 0) return 0;
  const plans = activations({
    board: afterFirst(board, first),
    w,
    available: new Map([[first.player.id, allowed]]),
    skillPlans: true,
  });
  let best = 0;
  for (const plan of plans)
    if (plan.player.id === first.player.id) best = Math.max(best, plan.value);
  return best;
}

function razzleVariant(candidates: readonly Candidate[], index: number): number {
  const plain = candidates[index]?.commands[0];
  if (plain?.type !== DECLARE || plain.razzleDazzle) return -1;
  return candidates.findIndex((candidate) => {
    const command = candidate.commands[0];
    return (
      command.type === DECLARE &&
      command.razzleDazzle === true &&
      command.playerId === plain.playerId &&
      command.action === plain.action &&
      command.against === plain.against &&
      command.blockReplacement === plain.blockReplacement
    );
  });
}

interface Priced {
  razzle: number;
  now: number;
  hold: number;
}

function priced(args: RazzleArgs): Priced | null {
  const razzle = razzleVariant(args.candidates, args.pick.index);
  if (razzle < 0) return null;
  const { w } = args;
  const now = secondWorth(args);
  const hold = holdWorth({
    now,
    later: [
      {
        worth: w.carrierKnockdown + w.stopScore * w.touchdown,
        rate: w.carrierThreatRate,
      },
    ],
    turns: matchTurnsLeft(args.board),
    held: 1,
  });
  return { razzle, now, hold };
}

export function razzleIndex(args: RazzleArgs): number {
  const price = priced(args);
  return price && price.now > 0 && price.now >= price.hold
    ? price.razzle
    : args.pick.index;
}

export interface RazzleOption {
  index: number;
  activation: Activation;
  cost: number;
}

export function bestRazzle({
  picks,
  ...args
}: Omit<RazzleArgs, "pick"> & {
  picks: readonly RazzleArgs["pick"][];
}): RazzleOption | null {
  let best: RazzleOption | null = null;
  let top = -Infinity;
  for (const pick of picks) {
    const price = priced({ ...args, pick });
    const worth = pick.activation.value + (price?.now ?? 0);
    if (!price || price.now <= 0 || worth <= top) continue;
    top = worth;
    best = {
      index: price.razzle,
      activation: pick.activation,
      cost: price.hold / args.w.touchdown,
    };
  }
  return best;
}
