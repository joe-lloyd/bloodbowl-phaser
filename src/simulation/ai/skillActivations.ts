import { type FieldPlayer as Player } from "./board";
import { hasSkill, SkillType } from "../../types/Skills";
import { canSecureBall } from "../../game/rules/secureBall";
import { type Context, gamble, tierFor } from "./activationContext";
import type { Activation } from "./activations";
import { blockFrom, hitValue, targetValue } from "./blockActivations";
import {
  canCarry,
  distance,
  firstBall,
  key,
  standing,
  toGoal,
} from "./board";
import { feedingCost, unfedChance } from "./feeding";
import { routesFor, withTeamReroll } from "./routes";
import { gazeActivations } from "./gazeActivations";
import { REPLACEMENT_PLANS } from "./replacementActivations";
import { ballAndChainActivations } from "./ballAndChainActivations";
import { bombActivations } from "./bombActivations";
import { throwTeammateActivations } from "./teammateActivations";
import { pickupPace, pickupScoreValue } from "./pickupActivations";
import type { ActionType } from "../../types/events";

export const SKILL_PLANS: Partial<
  Record<ActionType, (c: Context, player: Player) => Activation[]>
> = {
  secureBall: secureBallActivations,
  gaze: gazeActivations,
  multipleBlock: multipleBlockActivations,
  throwTeamMate: throwTeammateActivations,
  ballAndChain: ballAndChainActivations,
  throwBomb: bombActivations,
  ...REPLACEMENT_PLANS,
};

export function secureBallActivations(
  c: Context,
  player: Player
): Activation[] {
  const { board, w } = c;
  const ball = firstBall(board);
  if (
    ball.kind !== "loose" ||
    !canCarry(player) ||
    !canSecureBall(
      player,
      ball.at,
      board.everyone.filter((p) => p.id !== player.id)
    )
  )
    return [];
  const routes = routesFor({ board: board, player: player, securing: true });
  const route = (
    c.teamReroll
      ? withTeamReroll(routes, player, (skill) =>
          board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
        )
      : routes
  ).get(key(ball.at));
  if (!route) return [];
  const goal = toGoal(board, ball.at);
  const value =
    gamble(
      c,
      route,
      goal === 0
        ? (1 -
            unfedChance({
              c: c,
              player: player,
              action: "secureBall",
              at: route.to,
            })) *
            w.touchdown
        : w.pickup + pickupPace(c, player)
    ) -
    feedingCost({
      c: c,
      player: player,
      action: "secureBall",
      at: route.to,
      carrying: true,
    });
  if (pickupScoreValue(c, player) > value) return [];
  return [
    {
      player,
      action: "secureBall",
      intent: { kind: "secure-ball", route },
      tier: tierFor(route.chance, w.pickupMin, "pickup"),
      value,
      rolls: route.rolls,
    },
  ];
}

function multipleBlockActivations(c: Context, player: Player): Activation[] {
  if (!standing(player) || !hasSkill(player.skills, SkillType.MULTIPLE_BLOCK))
    return [];
  const targets = c.board.theirs.filter(
    (p) => standing(p) && distance(player.gridPosition, p.gridPosition) === 1
  );
  const reduced = {
    ...player,
    stats: { ...player.stats, ST: Math.max(1, player.stats.ST - 2) },
  };
  const noReroll = { ...c, teamReroll: false };
  const out: Activation[] = [];
  for (const [i, firstTarget] of targets.entries()) {
    const laterTargets = targets.slice(i + 1);
    for (const secondTarget of laterTargets) {
      const first = blockFrom({
        c: noReroll,
        attacker: reduced,
        target: firstTarget,
        from: player.gridPosition,
      });
      const second = blockFrom({
        c: noReroll,
        attacker: reduced,
        target: secondTarget,
        from: player.gridPosition,
      });
      const down = 1 - (1 - first.attackerDown) * (1 - second.attackerDown);
      const value =
        hitValue(c, first, targetValue(c, player, firstTarget)) +
        hitValue(c, second, targetValue(c, player, secondTarget)) -
        down * (c.turnover + c.w.ownDown) -
        feedingCost({
          c: c,
          player: player,
          action: "multipleBlock",
          at: player.gridPosition,
        });
      out.push({
        player,
        action: "multipleBlock",
        intent: {
          kind: "multiple-block",
          targets: [firstTarget, secondTarget],
        },
        tier: 1 - down >= c.w.sureBlock ? "sure-block" : "risky",
        value,
        rolls: [],
      });
    }
  }
  return out;
}
