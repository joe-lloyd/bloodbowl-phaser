import { type FieldPlayer as Player } from "./board";

import { PlayerStatus } from "../../types/Player";
import { BlockValidator } from "../../game/validators/BlockValidator";
import { type BlockRoll, blockPools, expectedBlock } from "./blockStrength";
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
  type blockOdds,
  casualtyChance,
  d6,
  fallCasualtyChance,
  knockdownPoints,
  teamRerollWorks,
} from "./chance";
import { brawlerBlockOdds } from "./proReroll";
import { SkillType, hasSkill } from "../../types/Skills";
import { blockFaces } from "./wrestle";
import { type Route, movesLeft } from "./routes";
import { rushTarget } from "./routeRules";
import { type Context, gamble } from "./activationContext";
import { injuryRiskValue, nextTurnReach, scoresNextTurn } from "./latePlans";
import { blockStrengths } from "./blockAssists";
import { memoOn, serialOf } from "./boardMemo";
import type { Activation } from "./activations";
import { pinBroken } from "./chompPin";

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
    ahead <= nextTurnReach(carrier) &&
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

export const targetValue = (
  c: Context,
  attacker: Player,
  target: Player
): number =>
  downValue(c, target, casualtyChance(attacker, target)) +
  (c.w.point > 0 ? c.w.point * knockdownPoints(attacker, target) : 0);

export const hitValue = (c: Context, odds: BlockOdds, down: number): number =>
  odds.knockdown * down + odds.strip * c.w.ballLoss;

export function struckValue(c: Context, victim: Player, hurt: number): number {
  if (victim.teamId === c.board.us) {
    const ballLost = carrierOf(c.board)?.id === victim.id ? c.w.ballLoss : 0;
    const knocked = standing(victim) ? c.w.ownDown : 0;
    return -(hurt * c.casualty + ballLost + knocked);
  }
  if (standing(victim))
    return downValue(c, victim, hurt) - contactBonus(c, victim);
  return hurt * (c.casualty + c.w.scorerOut * c.removal(victim).scorer);
}

export const threatValue = (c: Context, target: Player): number =>
  c.w.targetStrength * target.stats.ST +
  c.w.stopperDown * c.removal(target).stopper;

function downValue(c: Context, target: Player, hurt: number): number {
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

const helpedRolls = memoOn<BlockRoll>();

interface KnownBlock {
  roll: BlockRoll;
  odds: BlockOdds | null;
}

const knownBlocks = new WeakMap<Board, Map<number, KnownBlock>>();

function slotOf(c: Context, { attacker, target, from, blitz }: BlockFromArgs) {
  const { occupant } = c.board;
  const [home, stands] = [key(attacker.gridPosition), key(target.gridPosition)];
  if (occupant[home] !== attacker || occupant[stands] !== target) return null;
  const cells = occupant.length;
  const squares = (home * cells + stands) * cells + key(from);
  return squares * 4 + Number(blitz ?? false) * 2 + Number(c.teamReroll);
}

const brawlerOdds =
  (c: Context, attacker: Player, target: Player) =>
  (dice: BlockDice): BlockOdds =>
    brawlerBlockOdds({
      ...dice,
      worth: {
        ...dice,
        gain: targetValue(c, attacker, target),
        stripGain: c.w.ballLoss,
        loss: c.turnover + c.w.ownDown,
      },
    });

function freshBlock(args: BlockFromArgs): KnownBlock {
  const { c, attacker, target, from } = args;
  const strengths = blockStrengths(c.board, {
    attacker: { player: attacker, at: from },
    defender: { player: target, at: target.gridPosition },
    activeTeamId: c.board.us,
  });
  return { roll: blockDice(args, strengths), odds: null };
}

function knownBlock(args: BlockFromArgs): KnownBlock {
  const { c } = args;
  const slot = slotOf(c, args);
  if (slot === null) return freshBlock(args);
  let blocks = knownBlocks.get(c.board);
  if (!blocks) knownBlocks.set(c.board, (blocks = new Map<number, KnownBlock>()));
  let known = blocks.get(slot);
  if (!known) blocks.set(slot, (known = freshBlock(args)));
  return known;
}

interface Helped extends BlockFromArgs {
  helper: NonNullable<BlockFromArgs["helper"]>;
}

function helpedRoll(args: Helped): BlockRoll {
  const { c, attacker, target, from, helper, blitz = false } = args;
  const id = `${String(serialOf(attacker))}|${String(serialOf(target))}|${String(key(from))}|${String(serialOf(helper.player))}@${String(key(helper.at))}|${String(blitz)}|${String(c.teamReroll)}`;
  return helpedRolls(c.board, id, () => {
    const moved = { ...attacker, gridPosition: from };
    const players = c.board.everyone.map((p) => {
      if (p.id === attacker.id) return moved;
      return p.id === helper.player.id ? { ...p, gridPosition: helper.at } : p;
    });
    const strengths = blockValidator.analyzeBlock({
      attacker: moved,
      defender: target,
      allPlayers: players,
      activeTeamId: c.board.us,
    });
    return blockDice(args, strengths);
  });
}

export function blockFrom(args: BlockFromArgs): BlockOdds {
  const { c, attacker, target, helper, blitz = false } = args;
  const known: KnownBlock = helper
    ? { roll: helpedRoll({ ...args, helper }), odds: null }
    : knownBlock(args);
  if (!blitz && brawls(c, attacker))
    return expectedBlock(known.roll, brawlerOdds(c, attacker, target));
  known.odds ??= expectedBlock(known.roll);
  return known.odds;
}

function blockDice(
  { c, attacker, target, from, helper, blitz = false }: BlockFromArgs,
  strengths: Parameters<typeof blockPools>[1]
): BlockRoll {
  const rerolls = c.teamReroll && carrierOf(c.board)?.id === target.id;
  const projected = helper ? projectBoard(c.board, [helper]) : c.board;
  const matchup = { attacker, defender: target, blitz, attackerAt: from };
  return {
    pools: blockPools(matchup, strengths),
    reroll: rerolls ? teamRerollWorks(attacker) : 0,
    faces: blockFaces(projected, matchup),
  };
}

interface HitBack {
  stopped?: number;
  attacker: Player;
  target: Player;
  reach: number;
  attackerDown: number;
}

function hurtHitting(c: Context, hit: HitBack): number {
  const { attacker, target, reach } = hit;
  const falls = (1 - reach - (hit.stopped ?? 0)) * fallCasualtyChance(attacker);
  const struck = reach * hit.attackerDown * casualtyChance(target, attacker);
  return (falls + struck) * injuryRiskValue(c, attacker);
}

const brawls = (c: Context, attacker: Player) =>
  hasSkill(attacker.skills, SkillType.BRAWLER) &&
  c.board.gs.getRerollArbiter().onceAvailable(attacker, SkillType.BRAWLER);

function readyToBlock(player: Player): number {
  if (standing(player)) return 1;
  if (player.status !== PlayerStatus.PRONE || !hasSkill(player.skills, SkillType.JUMP_UP))
    return 0;
  return d6(player.stats.AG - 1);
}

export function blockActivations(c: Context, player: Player): Activation[] {
  const { board, w } = c;
  const ready = readyToBlock(player);
  if (!ready) return [];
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
      hitValue(c, odds, targetValue(c, player, target)) -
      odds.attackerDown * (c.turnover + w.ownDown) -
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
      tier: 1 - ready * odds.attackerDown >= w.sureBlock ? "sure-block" : "risky",
      value: ready * value,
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
  const { w } = c;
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
      reach * hitValue(c, odds, targetValue(c, player, target)) -
      (1 - chance - (route?.stopped ?? 0)) * (c.turnover + w.ownDown) -
      chance * pinBroken(c, from, target) -
      hurtHitting(c, {
        attacker: player,
        target,
        reach,
        stopped: route?.stopped ?? 0,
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
  const [normal, rushes] = movesLeft(c.board, player);
  const reach = Math.max(1, normal + rushes);
  return targets.flatMap((target) => {
    if (
      !standing(target) ||
      distance(player.gridPosition, target.gridPosition) > reach
    )
      return [];
    const blitz = blitzOn({
      c: c,
      player: player,
      target: target,
      moves: { routes: c.routes(player), normal, rushes },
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
      hitValue(c, odds, w.carrierKnockdown) -
      hitValue(c, before, w.carrierKnockdown) +
      (before.attackerDown - odds.attackerDown) * c.turnover;
    const price = gamble(c, route, gain);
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
        value: gamble(c, best.route, hit.value + best.gain),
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
      (1 - keeps) * (c.turnover + w.ownDown + w.ballLoss) -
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
