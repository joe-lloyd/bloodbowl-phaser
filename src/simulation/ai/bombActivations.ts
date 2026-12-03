import {
  type FieldPlayer as Player,
  type Square,
  carrierOf,
  distance,
  key,
  neighbours,
  standing,
} from "./board";
import { hasTackleZone } from "../../types/Player";
import type { Candidate } from "../candidates";
import { shortThrowAims } from "../../game/rules/throwTeammate";
import { weatherEffects } from "../../game/rules/weather";
import {
  bombInterceptPreviewLine,
  catchTarget,
} from "../../game/rules/rollPreview";
import { type Context, tierFor } from "./activationContext";
import type { Activation } from "./activations";
import { contactBonus, targetValue } from "./blockActivations";
import { casualtyChance, d6 } from "./chance";
import { accuracyCounts, cellAt, scatterFrom } from "./teammateActivations";

const CAUGHT_IN_BLAST = d6(4);

const ONLY_A_NATURAL_ONE = 1 / 6;

interface Blast {
  c: Context;
  bomber: Player;
}

function hitWorth({ c, bomber }: Blast, victim: Player): number {
  const hurt = casualtyChance(bomber, victim);
  if (victim.teamId === c.board.us) {
    const ballLost = carrierOf(c.board)?.id === victim.id ? c.w.ballLoss : 0;
    const knocked = standing(victim) ? c.w.ownDown : 0;
    return -(hurt * c.casualty + ballLost + knocked);
  }
  if (standing(victim))
    return targetValue(c, bomber, victim) - contactBonus(c, victim);
  return hurt * (c.casualty + c.w.scorerOut * c.removal(victim).scorer);
}

function explosion(blast: Blast, at: Square, direct?: Player): number {
  let value = direct ? hitWorth(blast, direct) : 0;
  for (const square of neighbours(at)) {
    const caught = blast.c.board.occupant[key(square)];
    if (caught && caught.id !== direct?.id)
      value += CAUGHT_IN_BLAST * hitWorth(blast, caught);
  }
  return value;
}

function thrownOn(blast: Blast, catcher: Player): number {
  const { board } = blast.c;
  const rivals = catcher.teamId === board.us ? board.theirs : board.ours;
  let nearest: Player | undefined;
  for (const rival of rivals) {
    const gap = distance(rival.gridPosition, catcher.gridPosition);
    if (!nearest || gap < distance(nearest.gridPosition, catcher.gridPosition))
      nearest = rival;
  }
  const target = nearest ?? catcher;
  return explosion(blast, target.gridPosition, target);
}

function landing(blast: Blast, at: Square): number {
  const { board } = blast.c;
  const sitter = board.occupant[key(at)];
  const value = explosion(blast, at, sitter);
  if (!sitter || !hasTackleZone(sitter)) return value;
  const rivals = sitter.teamId === board.us ? board.theirs : board.ours;
  const state = board.gs.getState();
  const caught = d6(catchTarget(sitter, rivals, state, "pass"));
  return (1 - caught) * value + caught * thrownOn(blast, sitter);
}

function landings(blast: Blast): (at: Square) => number {
  const seen = new Map<number, number>();
  return (at) => {
    let value = seen.get(key(at));
    if (value === undefined) seen.set(key(at), (value = landing(blast, at)));
    return value;
  };
}

function bombOdds(c: Context, bomber: Player, aim: Square) {
  const from = bomber.gridPosition;
  const range = c.board.gs.getPassController().measureRange(from, aim);
  const modifier =
    range.modifier -
    c.board.marks.getUint8(key(from)) +
    weatherEffects(c.board.weather).passingAbility;
  const [accurate, fumble] = accuracyCounts(bomber.stats.PA, modifier);
  return {
    quick: range.type === "Quick Pass",
    accurate: accurate / 6,
    scatter: (6 - accurate - fumble) / 6,
    fumble: fumble / 6,
    needed: Math.max(2, Math.min(6, bomber.stats.PA - modifier)),
  };
}

interface Interception {
  chance: number;
  by: Player | null;
}

function interception(c: Context, bomber: Player, aim: Square): Interception {
  const { board } = c;
  const eligible = board.gs.getPassController().checkInterceptions({
    from: bomber.gridPosition,
    target: aim,
    opponents: board.theirs,
    isAccurate: true,
  });
  let best: Interception = { chance: 0, by: null };
  for (const { playerId } of eligible) {
    const interceptor = board.theirs.find((p) => p.id === playerId);
    if (!interceptor) continue;
    const line = bombInterceptPreviewLine(interceptor, board.ours);
    const chance = d6(line.accurate);
    if (chance > best.chance) best = { chance, by: interceptor };
  }
  return best;
}

interface Throw {
  blast: Blast;
  land: (at: Square) => number;
  fumbled: number;
}

function throwAt({ blast, land, fumbled }: Throw, aim: Square): Activation {
  const { c, bomber } = blast;
  const odds = bombOdds(c, bomber, aim);
  let scattered = 0;
  for (const [cell, p] of scatterFrom(aim)) scattered += p * land(cellAt(cell));
  const lands = odds.accurate * land(aim) + odds.scatter * scattered;
  const stolen = interception(c, bomber, aim);
  const thrownBack = stolen.by ? thrownOn(blast, stolen.by) : 0;
  const flies = 1 - odds.fumble;
  return {
    player: bomber,
    action: "throwBomb",
    intent: { kind: "bomb", aim },
    tier: tierFor(flies, c.w.sureBlock, "sure-block"),
    value:
      (1 - stolen.chance) * lands +
      stolen.chance * flies * thrownBack +
      odds.fumble * fumbled,
    rolls: [{ kind: "pass", target: odds.needed }],
  };
}

function safeAims(c: Context, bomber: Player): Square[] {
  if (c.board.marks.getUint8(key(bomber.gridPosition)) > 0) return [];
  return shortThrowAims(bomber.gridPosition).filter((aim) => {
    const odds = bombOdds(c, bomber, aim);
    return odds.quick && odds.fumble <= ONLY_A_NATURAL_ONE;
  });
}

export function bombActivations(c: Context, bomber: Player): Activation[] {
  if (!standing(bomber)) return [];
  const blast = { c, bomber };
  const bomb: Throw = {
    blast,
    land: landings(blast),
    fumbled: explosion(blast, bomber.gridPosition, bomber) - c.turnover,
  };
  let best: Activation | null = null;
  for (const aim of safeAims(c, bomber)) {
    const plan = throwAt(bomb, aim);
    if (!best || plan.value > best.value) best = plan;
  }
  return best && best.value > 0 ? [best] : [];
}

export function bombStep(
  candidates: readonly Candidate[],
  id: string,
  aim: Square
): number {
  return candidates.findIndex(({ commands }) => {
    const command = commands[0];
    return (
      command.type === "throw-bomb" &&
      command.throwerId === id &&
      command.x === aim.x &&
      command.y === aim.y
    );
  });
}
