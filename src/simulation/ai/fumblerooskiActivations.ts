import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  canCarry,
  key,
  mapBalls,
  neighbours,
  standing,
  toGoal,
} from "./board";
import {
  type Context,
  bestReach,
  context,
  gamble,
  tierFor,
} from "./activationContext";
import type { Activation } from "./activations";
import { paceWorth } from "./ballActivations";
import { nextTurnReach } from "./latePlans";
import { SkillType, hasSkill } from "../../types/Skills";

function droppedAt(board: Board, carrier: Player, at: Square): Board {
  return {
    ...board,
    balls: mapBalls(board, (ball) =>
      ball.kind === "carried" && ball.carrier.id === carrier.id
        ? { id: ball.id, kind: "loose", at }
        : ball
    ),
  };
}

function freeSquare(board: Board, at: Square): boolean {
  return (
    board.occupant[key(at)] === undefined &&
    board.balls.every((ball) => ball.kind === "none" || key(ball.at) !== key(at))
  );
}

function dropFor(c: Context, carrier: Player, at: Square): Activation | null {
  const { board, w } = c;
  const available = new Map(c.available);
  available.delete(carrier.id);
  const after = context({ board: droppedAt(board, carrier, at), w, available });
  const carrierReach = bestReach(c, carrier);
  let best: Activation | null = null;
  for (const mate of board.ours) {
    if (mate.id === carrier.id || !standing(mate) || !canCarry(mate)) continue;
    if (!available.get(mate.id)?.has("move")) continue;
    const pickup = after.routes(mate).get(key(at));
    if (!pickup) continue;
    const runOn = mate.stats.MA - pickup.path.length;
    const mateReach = Math.max(0, toGoal(board, at) - runOn);
    const gain =
      (carrierReach - mateReach) * w.advance * c.urgency +
      paceWorth(c, nextTurnReach(mate) - nextTurnReach(carrier));
    const { chance } = pickup;
    const value = gamble(c, chance, gain) - (1 - chance) * w.ballLoss;
    if (best && value <= best.value) continue;
    best = {
      player: carrier,
      action: "move",
      intent: { kind: "fumblerooski", aim: at },
      tier: tierFor(chance, w.safeMove, "handoff"),
      value,
      rolls: [],
    };
  }
  return best;
}

export function fumblerooskiActivations(
  c: Context,
  carrier: Player
): Activation[] {
  const actions = c.available.get(carrier.id);
  if (
    !c.skillPlans ||
    !hasSkill(carrier.skills, SkillType.FUMBLEROOSKI) ||
    !actions?.has("move") ||
    actions.has("handoff")
  )
    return [];
  return neighbours(carrier.gridPosition)
    .filter((at) => freeSquare(c.board, at))
    .flatMap((at) => dropFor(c, carrier, at) ?? []);
}
