import {
  type FieldPlayer as Player,
  type Square,
  carrierOf,
  key,
  standing,
} from "./board";
import { landingAt } from "../../game/rules/pitchSquares";
import { DIRS, toCardinalIndex } from "../../game/operations/throwInTemplate";
import { blockDiceForStrength } from "../../game/validators/BlockValidator";
import type { Context } from "./activationContext";
import type { Activation } from "./activations";
import { blockFrom, targetValue } from "./blockActivations";
import { carriedValue } from "./carriedInjuries";
import { type Chance, blockOdds, casualtyChance, chain } from "./chance";
import { movesLeft } from "./routes";
import { rushTarget } from "./routeRules";
import { chooserFaces } from "./wrestle";

const FACINGS = DIRS.filter((_, index) => index % 2 === 0);
const DEVIATIONS = [-1, 0, 1] as const;

interface Lurch {
  gain: number;
  turnover: Chance;
  onward: Chance;
  to: Square;
}

interface Swing {
  c: Context;
  fanatic: Player;
  rush: Chance;
  seen: Map<string, Plan>;
}

interface Plan {
  value: number;
  turnover: Chance;
  facing: Square | null;
}

interface Step {
  at: Square;
  normal: number;
  rushes: number;
}

const STAY: Plan = { value: 0, turnover: 0, facing: null };

function lurchSquares(at: Square, facing: Square): Square[] {
  const ahead = toCardinalIndex(facing.x, facing.y);
  return DEVIATIONS.map((offset) => DIRS[(ahead + offset + 8) % 8])
    .filter((dir): dir is Square => dir !== undefined)
    .map((dir) => ({ x: at.x + dir.x, y: at.y + dir.y }));
}

function hitOpponent(swing: Swing, at: Square, target: Player): Lurch {
  const { c } = swing;
  const fanatic = { ...swing.fanatic, gridPosition: at };
  const odds = blockFrom({ c, attacker: swing.fanatic, target, from: at });
  return {
    gain: odds.knockdown * targetValue(c, fanatic, target),
    turnover: odds.attackerDown,
    onward: 1 - odds.attackerDown,
    to: target.gridPosition,
  };
}

function hitTeamMate(swing: Swing, at: Square, mate: Player): Lurch {
  const { c } = swing;
  const fanatic = { ...swing.fanatic, gridPosition: at };
  const odds = blockOdds({
    dice: blockDiceForStrength(fanatic.stats.ST, mate.stats.ST).diceCount,
    attackerPicks: true,
    reroll: 0,
    faces: chooserFaces(c.board, { attacker: fanatic, defender: mate }),
  });
  const dropped = carrierOf(c.board)?.id === mate.id ? c.w.ballLoss : 0;
  const hurt = casualtyChance(fanatic, mate) * c.casualty + dropped;
  return {
    gain: -odds.knockdown * hurt,
    turnover: odds.attackerDown,
    onward: 1 - odds.attackerDown,
    to: mate.gridPosition,
  };
}

function pushDown(swing: Swing, lying: Player): Lurch {
  const { c, fanatic } = swing;
  const hurt = casualtyChance(fanatic, lying);
  const ours = lying.teamId === c.board.us;
  const worth = ours
    ? -c.casualty
    : c.casualty + c.w.scorerOut * c.removal(lying).scorer;
  const carried = ours ? 0 : carriedValue(c, lying, hurt);
  return {
    gain: hurt * worth + carried,
    turnover: 0,
    onward: 1,
    to: lying.gridPosition,
  };
}

function lurchInto(swing: Swing, at: Square, into: Square): Lurch {
  switch (landingAt(into)) {
    case "crowd":
      return { gain: 0, turnover: 1, onward: 0, to: into };
    case "wall":
    case "pit":
      return { gain: 0, turnover: 0, onward: 1, to: at };
    case "pitch":
      return lurchOnto(swing, at, into);
  }
}

function lurchOnto(swing: Swing, at: Square, into: Square): Lurch {
  const there = swing.c.board.occupant[key(into)];
  if (!there || there.id === swing.fanatic.id)
    return { gain: 0, turnover: 0, onward: 1, to: into };
  if (!standing(there)) return pushDown(swing, there);
  return there.teamId === swing.c.board.us
    ? hitTeamMate(swing, at, there)
    : hitOpponent(swing, at, there);
}

function afterRush(lurch: Lurch, rush: Chance): Lurch {
  const falls = lurch.onward * (1 - rush);
  return {
    ...lurch,
    turnover: lurch.turnover + falls,
    onward: lurch.onward - falls,
  };
}

function facingPlan(swing: Swing, step: Step, facing: Square): Plan {
  const rushing = step.normal === 0;
  const next = {
    normal: rushing ? 0 : step.normal - 1,
    rushes: rushing ? step.rushes - 1 : step.rushes,
  };
  const cost = swing.c.turnover + swing.c.downed;
  const share = 1 / DEVIATIONS.length;
  const plan: Plan = { value: 0, turnover: 0, facing };
  for (const into of lurchSquares(step.at, facing)) {
    const raw = lurchInto(swing, step.at, into);
    const lurch = rushing ? afterRush(raw, swing.rush) : raw;
    const onward =
      lurch.onward > 0 ? bestPlan(swing, { at: lurch.to, ...next }) : STAY;
    plan.value +=
      share *
      (lurch.gain - lurch.turnover * cost + lurch.onward * onward.value);
    plan.turnover += share * (lurch.turnover + lurch.onward * onward.turnover);
  }
  return plan;
}

function bestPlan(swing: Swing, step: Step): Plan {
  if (step.normal + step.rushes === 0) return STAY;
  const id = `${String(key(step.at))}/${String(step.normal)}/${String(step.rushes)}`;
  const known = swing.seen.get(id);
  if (known) return known;
  let best = STAY;
  for (const facing of FACINGS) {
    const plan = facingPlan(swing, step, facing);
    if (plan.value > best.value) best = plan;
  }
  swing.seen.set(id, best);
  return best;
}

export function ballAndChainActivations(
  c: Context,
  fanatic: Player
): Activation[] {
  if (!standing(fanatic)) return [];
  const [normal, rushes] = movesLeft(c.board, fanatic);
  const rush = chain({
    player: fanatic,
    rolls: [{ kind: "rush", target: rushTarget(c.board, fanatic) }],
    teamReroll: false,
  });
  const swing: Swing = { c, fanatic, rush, seen: new Map() };
  const plan = bestPlan(swing, { at: fanatic.gridPosition, normal, rushes });
  if (!plan.facing || plan.value <= 0) return [];
  return [
    {
      player: fanatic,
      action: "ballAndChain",
      intent: { kind: "ball-and-chain", aim: plan.facing },
      tier: 1 - plan.turnover >= c.w.sureBlock ? "sure-block" : "risky",
      value: plan.value,
      rolls: [],
    },
  ];
}
