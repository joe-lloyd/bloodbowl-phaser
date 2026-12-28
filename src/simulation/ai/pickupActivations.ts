import { POINTS } from "../../game/deathbowl/points";
import {
  type Board,
  type FieldPlayer as Player,
  canCarry,
  firstBall,
  key,
  standing,
  toGoal,
} from "./board";
import { type Context, gamble, tierFor } from "./activationContext";
import { nextTurnReach } from "./latePlans";
import type { Activation } from "./activations";
import { CARRY_TURNS, paceWorth } from "./ballActivations";
import { feedingCost, unfedChance } from "./feeding";
import { type Route, movesLeft, routesFor } from "./routes";
import { sequenceOutcome } from "./chance";
import { SkillType, hasSkill } from "../../types/Skills";
import { PlayerStatus } from "../../types/Player";
import { standUpCost } from "../../game/skills/movement";
import { withDriveModifiers } from "../../game/kickoff/driveEffects";

function couldPickUp(c: Context, player: Player): boolean {
  const ball = firstBall(c.board);
  return (
    ball.kind === "loose" &&
    standing(player) &&
    canCarry(player) &&
    c.available.has(player.id) &&
    c.routes(player).has(key(ball.at))
  );
}

export function pickupPace(c: Context, player: Player): number {
  const quickest = Math.max(
    nextTurnReach(player),
    ...c.board.ours.filter((p) => couldPickUp(c, p)).map((element) => nextTurnReach(element))
  );
  return paceWorth(
    c,
    nextTurnReach(player) - quickest,
    hasSkill(player.skills, SkillType.MY_BALL) ? CARRY_TURNS : 1
  );
}

function afterPickup(board: Board, player: Player, pickup: Route) {
  const moved = {
    ...player,
    status: PlayerStatus.ACTIVE,
    gridPosition: pickup.to,
  };
  const occupant = [...board.occupant];
  occupant[key(player.gridPosition)] = undefined;
  occupant[key(pickup.to)] = moved;
  const after = {
    ...board,
    occupant,
    ours: board.ours.map((p) => (p.id === player.id ? moved : p)),
    everyone: board.everyone.map((p) => (p.id === player.id ? moved : p)),
    ball: { kind: "carried" as const, at: pickup.to, carrier: moved },
  };
  return { after, moved };
}

function scoringEndings(c: Context, player: Player, pickup: Route): Route[] {
  const { board } = c;
  const extraUsed =
    pickup.squares +
    (player.status === PlayerStatus.PRONE
      ? standUpCost(withDriveModifiers(player, board.gs.getState()))
      : 0);
  const [normal, rushes] = movesLeft(board, player);
  if (toGoal(board, pickup.to) > normal + rushes - pickup.squares) return [];
  const { after, moved } = afterPickup(board, player, pickup);
  const endings: Route[] = [
    ...routesFor({
      board: after,
      player: moved,
      securing: false,
      extraUsed: extraUsed,
    }).values(),
  ];
  if (toGoal(board, pickup.to) === 0)
    endings.push({ to: pickup.to, path: [], squares: 0, rolls: [], chance: pickup.chance });
  return endings.filter((end) => toGoal(board, end.to) === 0);
}

export function pickupScoreValue(c: Context, player: Player): number {
  const { board, w } = c;
  const ball = firstBall(board);
  if (ball.kind !== "loose") return -Infinity;
  const pickup = c.routes(player).get(key(ball.at));
  if (!pickup) return -Infinity;
  let value = -Infinity;
  for (const end of scoringEndings(c, player, pickup)) {
    const result = sequenceOutcome(
      [{ player, rolls: [...pickup.rolls, ...end.rolls] }],
      c.teamReroll,
      (_, skill) =>
        board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
    );
    value = Math.max(
      value,
      gamble(
        c,
        { chance: result.success, stopped: result.held },
        (1 -
          unfedChance({ c: c, player: player, action: "move", at: end.to })) *
          w.touchdown
      ) -
        feedingCost({
          c: c,
          player: player,
          action: "move",
          at: end.to,
          carrying: true,
        })
    );
  }
  return value;
}

export function pickupActivation(c: Context, player: Player): Activation[] {
  const { board, w } = c;
  const ball = firstBall(board);
  if (ball.kind !== "loose" || !canCarry(player)) return [];
  const route = c.routes(player).get(key(ball.at));
  if (!route) return [];
  return [
    {
      player,
      action: "move",
      intent: { kind: "pickup", route },
      tier: tierFor(route.chance, w.pickupMin, "pickup"),
      value: Math.max(
        gamble(c, route, w.pickup + pickupPace(c, player) + w.point * POINTS["pick-up"]),
        pickupScoreValue(c, player)
      ),
      rolls: route.rolls,
    },
  ];
}
