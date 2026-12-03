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
import {
  DIRECTIONS,
  accuracyCounts,
  cellAt,
  scatterFrom,
} from "./teammateActivations";

const CAUGHT_IN_BLAST = d6(4);

const REACH = 4;
const SIDE = 2 * REACH + 1;
const SHORTLIST = 3;
const SCATTER_STEP = 1 / DIRECTIONS.length;

const offset = (dx: number, dy: number) => (dy + REACH) * SIDE + dx + REACH;

function spread(
  table: ReadonlyMap<number, number>,
  centre: number,
  ring: number
): Map<number, number> {
  const out = new Map<number, number>();
  const bump = (at: number, p: number) => out.set(at, (out.get(at) ?? 0) + p);
  for (const [at, p] of table) {
    const [dx, dy] = [(at % SIDE) - REACH, Math.floor(at / SIDE) - REACH];
    if (centre > 0) bump(at, p * centre);
    for (const [ex, ey] of DIRECTIONS) bump(offset(dx + ex, dy + ey), p * ring);
  }
  return out;
}

const AIMED = new Map([[offset(0, 0), 1]]);
const SCATTERED = spread(
  spread(spread(AIMED, 0, SCATTER_STEP), 0, SCATTER_STEP),
  0,
  SCATTER_STEP
);
const ACCURATE_HITS = spread(AIMED, 1, CAUGHT_IN_BLAST);
const SCATTERED_HITS = spread(SCATTERED, 1, CAUGHT_IN_BLAST);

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

function catchChance({ board }: Context, sitter: Player): number {
  if (!hasTackleZone(sitter)) return 0;
  const rivals = sitter.teamId === board.us ? board.theirs : board.ours;
  return d6(catchTarget(sitter, rivals, board.gs.getState(), "pass"));
}

function landing(blast: Blast, at: Square): number {
  const sitter = blast.c.board.occupant[key(at)];
  const value = explosion(blast, at, sitter);
  if (!sitter) return value;
  const caught = catchChance(blast.c, sitter);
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

function quickValue({ blast, fumbled }: Throw, aim: Square): number | null {
  const { c, bomber } = blast;
  const odds = bombOdds(c, bomber, aim);
  let value = odds.fumble * fumbled;
  let reached = false;
  for (const victim of c.board.everyone) {
    const [dx, dy] = [
      victim.gridPosition.x - aim.x,
      victim.gridPosition.y - aim.y,
    ];
    if (Math.max(Math.abs(dx), Math.abs(dy)) > REACH) continue;
    reached = true;
    const hit =
      odds.accurate * (ACCURATE_HITS.get(offset(dx, dy)) ?? 0) +
      odds.scatter * (SCATTERED_HITS.get(offset(dx, dy)) ?? 0);
    value += hit * hitWorth(blast, victim);
  }
  const sitter = c.board.occupant[key(aim)];
  if (sitter)
    value -=
      odds.accurate * catchChance(c, sitter) * explosion(blast, aim, sitter);
  return reached ? value : null;
}

function shortlist(bomb: Throw, aims: readonly Square[]): Square[] {
  return aims
    .flatMap((aim) => {
      const value = quickValue(bomb, aim);
      return value === null ? [] : { aim, value };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, SHORTLIST)
    .map(({ aim }) => aim);
}

export function bombActivations(c: Context, bomber: Player): Activation[] {
  if (!standing(bomber)) return [];
  const blast = { c, bomber };
  const bomb: Throw = {
    blast,
    land: landings(blast),
    fumbled: explosion(blast, bomber.gridPosition, bomber) - c.turnover,
  };
  const aims = shortlist(bomb, safeAims(c, bomber));
  let best: Activation | null = null;
  for (const aim of aims) {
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
