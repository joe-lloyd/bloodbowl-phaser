import { type FieldPlayer as Player } from "./board";

import {
  BlockValidator,
  blockDiceForStrength,
} from "../../game/validators/BlockValidator";
import { D6_CAP } from "../../game/skills/rules/DauntlessRule";
import {
  type Board,
  type Square,
  acrossGap,
  carrierOf,
  distance,
  key,
  neighbours,
  standing,
  toGoal,
  projectBoard,
} from "./board";
import {
  type BlockOdds,
  type Chance,
  blockOdds,
  casualtyChance,
  d6,
  fallCasualtyChance,
  teamRerollWorks,
} from "./chance";
import { brawlerBlockOdds } from "./proReroll";
import { SkillType, hasSkill } from "../../types/Skills";
import { blockFaces } from "./wrestle";
import { type Route, movesLeft } from "./routes";
import { rushTarget } from "./routeRules";
import { type Context, gamble } from "./activationContext";
import { injuryRiskValue, scoresNextTurn } from "./latePlans";
import { memoOn, serialOf } from "./boardMemo";
import type { Activation } from "./activations";
import { pinBroken } from "./chompPin";
import { carriedValue } from "./carriedInjuries";

const blockValidator = new BlockValidator();

interface OurCarrierBonusArgs {
  c: Context;
  carrier: Player;
  target: Player;
  near: number;
}

function ourCarrierBonus({
  c,
  carrier,
  target,
  near,
}: OurCarrierBonusArgs): number {
  const { board, w } = c;
  if (near === 1) return w.freeCarrier;
  const from = carrier.gridPosition;
  const at = target.gridPosition;
  const ahead = toGoal(board, from) - toGoal(board, at);
  const lane =
    ahead > 0 &&
    ahead <= carrier.stats.MA + 2 &&
    acrossGap(board, at, from) <= 2;
  return (near <= 2 ? w.knockdown : 0) + (lane ? w.lane : 0);
}

function contactBonus(c: Context, target: Player): number {
  const carrier = carrierOf(c.board);
  if (!carrier || carrier.id === target.id) return 0;
  const near = distance(target.gridPosition, carrier.gridPosition);
  if (carrier.teamId === c.board.us)
    return ourCarrierBonus({ c, carrier, target, near });
  return near === 1 ? c.w.cageBreak : 0;
}

export function targetValue(
  c: Context,
  attacker: Player,
  target: Player
): number {
  const hurt = casualtyChance(attacker, target);
  return downValue(c, target, hurt) + carriedValue(c, target, hurt);
}

export function struckValue(c: Context, victim: Player, hurt: number): number {
  if (victim.teamId === c.board.us) {
    const ballLost = carrierOf(c.board)?.id === victim.id ? c.w.ballLoss : 0;
    const knocked = standing(victim) ? c.downed : 0;
    return -(hurt * c.casualty + ballLost + knocked);
  }
  const carried = carriedValue(c, victim, hurt);
  if (standing(victim))
    return downValue(c, victim, hurt) - contactBonus(c, victim) + carried;
  return (
    hurt * (c.casualty + c.w.scorerOut * c.removal(victim).scorer) + carried
  );
}

export const threatValue = (c: Context, target: Player): number =>
  c.w.targetStrength * target.stats.ST +
  c.w.stopperDown * c.removal(target).stopper;

export function downValue(c: Context, target: Player, hurt: number): number {
  const { w } = c;
  const { scorer } = c.removal(target);
  const out = hurt * (c.casualty + w.scorerOut * scorer);
  if (carrierOf(c.board)?.id === target.id)
    return (
      w.carrierKnockdown +
      w.stopScore * w.touchdown * scoresNextTurn(c.board, target) +
      out
    );
  return (
    w.knockdown +
    contactBonus(c, target) +
    threatValue(c, target) +
    w.scorerDown * scorer +
    out
  );
}

interface BlockFromArgs {
  c: Context;
  attacker: Player;
  target: Player;
  from: Square;
  helper?: { player: Player; at: Square };
  blitz?: boolean;
}

type BlockDice = Parameters<typeof blockOdds>[0];

interface Weighted<T> {
  value: T;
  chance: Chance;
}

const diceMemo = memoOn<readonly Weighted<BlockDice>[]>();

const helperKey = (helper: BlockFromArgs["helper"]) =>
  helper ? `${String(serialOf(helper.player))}@${String(key(helper.at))}` : "-";

const mixed = (parts: readonly Weighted<BlockOdds>[]): BlockOdds => ({
  knockdown: parts.reduce((sum, p) => sum + p.chance * p.value.knockdown, 0),
  attackerDown: parts.reduce(
    (sum, p) => sum + p.chance * p.value.attackerDown,
    0
  ),
});

const brawlerOdds =
  (c: Context, attacker: Player, target: Player) =>
  (dice: BlockDice): BlockOdds =>
    brawlerBlockOdds({
      ...dice,
      worth: {
        ...dice,
        gain: targetValue(c, attacker, target),
        loss: c.turnover + c.downed,
      },
    });

export function blockFrom(args: BlockFromArgs): BlockOdds {
  const { c, attacker, target, from, helper, blitz = false } = args;
  const rolls = diceMemo(
    c.board,
    `${String(serialOf(attacker))}|${String(serialOf(target))}|${String(key(from))}|${helperKey(helper)}|${String(blitz)}|${String(c.teamReroll)}`,
    () => blockDice(args)
  );
  const odds =
    blitz || !brawls(c, attacker)
      ? blockOdds
      : brawlerOdds(c, attacker, target);
  return mixed(
    rolls.map(({ value, chance }) => ({ value: odds(value), chance }))
  );
}

function dauntlessChance(attacker: Player, target: Player): Chance {
  const gap = target.stats.ST - attacker.stats.ST;
  if (!hasSkill(attacker.skills, SkillType.DAUNTLESS) || gap <= 0) return 0;
  return target.stats.ST >= D6_CAP ? 0 : d6(gap + 1);
}

interface StrengthArgs {
  attacker: Player;
  target: Player;
  blitz: boolean;
  assisted: number;
}

function strengthRolls({
  attacker,
  target,
  blitz,
  assisted,
}: StrengthArgs): Weighted<number>[] {
  const horns = blitz && hasSkill(attacker.skills, SkillType.HORNS);
  const strength = assisted + (horns ? 1 : 0);
  const matched = dauntlessChance(attacker, target);
  if (matched === 0) return [{ value: strength, chance: 1 }];
  return [
    { value: strength, chance: 1 - matched },
    {
      value: strength + target.stats.ST - attacker.stats.ST,
      chance: matched,
    },
  ];
}

function blockDice({
  c,
  attacker,
  target,
  from,
  helper,
  blitz = false,
}: BlockFromArgs): Weighted<BlockDice>[] {
  const moved = { ...attacker, gridPosition: from };
  const players = c.board.everyone.map((p) => {
    if (p.id === attacker.id) return moved;
    return p.id === helper?.player.id ? { ...p, gridPosition: helper.at } : p;
  });
  const analysis = blockValidator.analyzeBlock({
    attacker: moved,
    defender: target,
    allPlayers: players,
    activeTeamId: c.board.us,
  });
  const rerolls = c.teamReroll && carrierOf(c.board)?.id === target.id;
  const projected = projectBoard(c.board, [
    { player: attacker, at: from },
    ...(helper ? [{ player: helper.player, at: helper.at }] : []),
  ]);
  const shared = {
    reroll: rerolls ? teamRerollWorks(attacker) : 0,
    faces: blockFaces(projected, { attacker: moved, defender: target, blitz }),
  };
  return strengthRolls({
    attacker,
    target,
    blitz,
    assisted: analysis.attackerST,
  }).map(({ value, chance }) => {
    const rolled = blockDiceForStrength(value, analysis.defenderST);
    return {
      value: {
        dice: rolled.diceCount,
        attackerPicks: !rolled.isUphill,
        ...shared,
      },
      chance,
    };
  });
}

interface HitBack {
  attacker: Player;
  target: Player;
  reach: number;
  attackerDown: number;
}

function hurtHitting(c: Context, hit: HitBack): number {
  const { attacker, target, reach } = hit;
  const falls = (1 - reach) * fallCasualtyChance(attacker);
  const struck = reach * hit.attackerDown * casualtyChance(target, attacker);
  return (falls + struck) * injuryRiskValue(c, attacker);
}

const brawls = (c: Context, attacker: Player) =>
  hasSkill(attacker.skills, SkillType.BRAWLER) &&
  c.board.gs.getRerollArbiter().onceAvailable(attacker, SkillType.BRAWLER);

export function blockActivations(c: Context, player: Player): Activation[] {
  const { board, w } = c;
  if (!standing(player)) return [];
  const out: Activation[] = [];
  for (const target of board.theirs) {
    if (
      !standing(target) ||
      distance(target.gridPosition, player.gridPosition) !== 1
    )
      continue;
    const odds = blockFrom({
      c: c,
      attacker: player,
      target: target,
      from: player.gridPosition,
    });
    const value =
      odds.knockdown * targetValue(c, player, target) -
      odds.attackerDown * (c.turnover + c.downed) -
      (1 - odds.attackerDown) * pinBroken(c, player.gridPosition, target) -
      hurtHitting(c, {
        attacker: player,
        target,
        reach: 1,
        attackerDown: odds.attackerDown,
      });
    if (value <= 0) continue;
    out.push({
      player,
      action: "block",
      intent: { kind: "block", target },
      tier: 1 - odds.attackerDown >= w.sureBlock ? "sure-block" : "risky",
      value,
      rolls: [],
    });
  }
  return out;
}

function isCageWall(board: Board, target: Player): boolean {
  const carrier = carrierOf(board);
  return (
    !!carrier &&
    carrier.teamId !== board.us &&
    carrier.id !== target.id &&
    distance(target.gridPosition, carrier.gridPosition) === 1
  );
}

interface BlitzSquaresArgs {
  player: Player;
  target: Player;
  routes: Map<number, Route>;
  moves: number;
}

function blitzSquares({
  player,
  target,
  routes,
  moves,
}: BlitzSquaresArgs): (Route | null)[] {
  const adjacentNow = distance(target.gridPosition, player.gridPosition) === 1;
  const froms: (Route | null)[] = adjacentNow ? [null] : [];
  for (const s of neighbours(target.gridPosition)) {
    const route = routes.get(key(s));

    if (route && route.squares < moves) froms.push(route);
  }
  return froms;
}

interface Moves {
  routes: Map<number, Route>;
  normal: number;
  rushes: number;
}

interface Blitz {
  route: Route | null;
  value: number;
  chance: number;
}

interface BestBlitzArgs {
  c: Context;
  player: Player;
  target: Player;
  moves: Moves;
}

interface BlitzReachArgs {
  board: Context["board"];
  player: Player;
  route: Route | null;
}

export function blitzReach({ board, player, route }: BlitzReachArgs): number {
  const [normal, rushes] = movesLeft(board, player);
  const steps = route?.squares ?? 0;
  if (steps >= normal + rushes) return 0;
  const rush = steps >= normal ? d6(rushTarget(board, player)) : 1;
  return (route?.chance ?? 1) * rush;
}

export interface MarkerHit {
  attacker: Player;
  target: Player;
  route: Route | null;
  blitz: boolean;
}

export function hitKeepsTurnChance(c: Context, hit: MarkerHit): number {
  const odds = blockFrom({
    c,
    attacker: hit.attacker,
    target: hit.target,
    from: hit.route?.to ?? hit.attacker.gridPosition,
    blitz: hit.blitz,
  });
  const reach = hit.blitz
    ? blitzReach({ board: c.board, player: hit.attacker, route: hit.route })
    : 1;
  return reach * (1 - odds.attackerDown);
}

function bestBlitz({
  c,
  player,
  target,
  moves: { routes, normal, rushes },
}: BestBlitzArgs): Blitz | null {
  let best: Blitz | null = null;
  const squares = blitzSquares({
    player: player,
    target: target,
    routes: routes,
    moves: normal + rushes,
  });
  for (const route of squares) {
    const from = route?.to ?? player.gridPosition;
    const odds = blockFrom({
      c: c,
      attacker: player,
      target: target,
      from: from,
      blitz: true,
    });
    const reach = blitzReach({ board: c.board, player, route });
    const chance = reach * (1 - odds.attackerDown);
    const value =
      reach * odds.knockdown * targetValue(c, player, target) -
      (1 - chance) * (c.turnover + c.downed) -
      chance * pinBroken(c, from, target) -
      hurtHitting(c, {
        attacker: player,
        target,
        reach,
        attackerDown: odds.attackerDown,
      });
    if (!best || value > best.value) best = { route, value, chance };
  }
  return best;
}

interface BlitzOnArgs {
  c: Context;
  player: Player;
  target: Player;
  moves: Moves;
}

function blitzOn({ c, player, target, moves }: BlitzOnArgs): Activation | null {
  const { board, w } = c;
  const best = bestBlitz({
    c: c,
    player: player,
    target: target,
    moves: moves,
  });
  if (!best || best.value <= 0) return null;
  const sure =
    carrierOf(board)?.id === target.id ||
    isCageWall(board, target) ||
    best.chance >= w.sureBlock;
  return {
    player,
    action: "blitz",
    intent: { kind: "blitz", target, route: best.route },
    tier: sure ? "blitz" : "risky",
    value: best.value,
    rolls: best.route?.rolls ?? [],
  };
}

export function blitzActivations(
  c: Context,
  player: Player,
  targets: readonly Player[] = c.board.theirs
): Activation[] {
  const routes = c.routes(player);
  const [normal, rushes] = movesLeft(c.board, player);
  return targets.flatMap((target) => {
    if (!standing(target)) return [];
    const blitz = blitzOn({
      c: c,
      player: player,
      target: target,
      moves: { routes, normal, rushes },
    });
    return blitz ? [blitz] : [];
  });
}

function bestHitOn(hits: Activation[], carrier: Player): Activation | null {
  let hit: Activation | null = null;
  for (const a of hits) {
    const aimed =
      (a.intent.kind === "block" || a.intent.kind === "blitz") &&
      a.intent.target.id === carrier.id;
    if (aimed && (!hit || a.value > hit.value)) hit = a;
  }
  return hit;
}

interface AssistRouteArgs {
  c: Context;
  player: Player;
  hit: { player: Player; from: Square; before: BlockOdds; blitz: boolean };
  carrier: Player;
}

function assistRoute({
  c,
  player,
  hit,
  carrier,
}: AssistRouteArgs): { route: Route; gain: number } | null {
  const { board, w } = c;
  const { from, before } = hit;
  const routes = c.moveRoutes(player);
  let best: { route: Route; gain: number } | null = null;
  let bestPrice = 0;
  for (const at of neighbours(carrier.gridPosition)) {
    if (
      board.marks.getUint8(key(at)) !== 1 ||
      (at.x === from.x && at.y === from.y)
    )
      continue;
    const route = routes.get(key(at));
    if (!route) continue;
    const odds = blockFrom({
      c: c,
      attacker: hit.player,
      target: carrier,
      from: from,
      helper: { player, at },
      blitz: hit.blitz,
    });
    const gain =
      (odds.knockdown - before.knockdown) * w.carrierKnockdown +
      (before.attackerDown - odds.attackerDown) * c.turnover;
    const price = gamble(c, route.chance, gain);
    if (price <= bestPrice) continue;
    best = { route, gain };
    bestPrice = price;
  }
  return best;
}

export function assistActivations(
  c: Context,
  hits: Activation[]
): Activation[] {
  const { board } = c;
  const carrier = carrierOf(board);
  if (!carrier || carrier.teamId === board.us) return [];
  const hit = bestHitOn(hits, carrier);
  if (!hit) return [];
  const blitz = hit.intent.kind === "blitz";
  const from =
    (hit.intent.kind === "blitz" ? hit.intent.route?.to : null) ??
    hit.player.gridPosition;
  const thrown = {
    player: hit.player,
    from,
    blitz,
    before: blockFrom({
      c: c,
      attacker: hit.player,
      target: carrier,
      from: from,
      blitz,
    }),
  };
  const out: Activation[] = [];
  const helpers = board.ours.filter(
    (player) =>
      player.id !== hit.player.id && c.available.get(player.id)?.has("move")
  );
  for (const player of helpers) {
    const best = assistRoute({
      c: c,
      player: player,
      hit: thrown,
      carrier: carrier,
    });
    if (best)
      out.push({
        player,
        action: "move",
        intent: { kind: "reposition", role: "mark", route: best.route },
        tier: "assist",
        value: gamble(c, best.route.chance, hit.value + best.gain),
        rolls: best.route.rolls,
      });
  }
  return out;
}

export function carrierBlitzActivations(
  c: Context,
  carrier: Player
): Activation[] {
  const { board, w } = c;
  const out: Activation[] = [];
  for (const marker of board.theirs) {
    if (
      !standing(marker) ||
      distance(marker.gridPosition, carrier.gridPosition) !== 1
    )
      continue;
    const odds = blockFrom({
      c,
      attacker: carrier,
      target: marker,
      from: carrier.gridPosition,
      blitz: true,
    });
    const reach = blitzReach({ board, player: carrier, route: null });
    const keeps = reach * (1 - odds.attackerDown);
    const value =
      reach * odds.knockdown * targetValue(c, carrier, marker) -
      (1 - keeps) * (c.turnover + c.downed + w.ballLoss) -
      hurtHitting(c, {
        attacker: carrier,
        target: marker,
        reach,
        attackerDown: odds.attackerDown,
      });
    if (value > 0)
      out.push({
        player: carrier,
        action: "blitz",
        intent: { kind: "blitz", target: marker, route: null },
        tier: "blitz",
        value,
        rolls: [],
      });
  }
  return out;
}
