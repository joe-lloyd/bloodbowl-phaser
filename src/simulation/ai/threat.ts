import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  canCarry,
  carrierOf,
  distance,
  key,
  neighbours,
  standing,
} from "./board";
import type { Context } from "./activationContext";
import { type Chance, d6, withReroll } from "./chance";
import { carryChances, scoreChances } from "./routes";
import { canReach } from "./latePlans";
import { passRange } from "./passRange";
import { notIntercepted } from "./interception";
import { SET_PIECE_ROLL, holdsSetPiece } from "./setPiece";
import {
  catchTarget,
  passTarget,
  throwConditions,
} from "../../game/rules/rollPreview";
import { SkillType, hasSkill } from "../../types/Skills";

type Field = (at: Square) => Chance;

const rerolled = (player: Player, skill: SkillType, chance: Chance): Chance =>
  hasSkill(player.skills, skill) ? withReroll(chance) : chance;

interface Fields {
  reach: Map<string, Field>;
  carry: Map<string, Field>;
  reachers: Map<number, number>;
}

interface Memo<K, V> {
  get(id: K): V | undefined;
  set(id: K, value: V): unknown;
}

function remembered<K, V>(memo: Memo<K, V>, id: K, make: () => V): V {
  const known = memo.get(id);
  if (known !== undefined) return known;
  const made = make();
  memo.set(id, made);
  return made;
}

const fieldsOf = new WeakMap<Board, Fields>();

const fields = (board: Board): Fields =>
  remembered(fieldsOf, board, () => ({
    reach: new Map<string, Field>(),
    carry: new Map<string, Field>(),
    reachers: new Map<number, number>(),
  }));

const reachOf = (board: Board, player: Player): Field =>
  remembered(fields(board).reach, player.id, () => scoreChances(board, player));

const carryOf = (board: Board, player: Player): Field =>
  remembered(fields(board).carry, player.id, () => carryChances(board, player));

const reachers = (board: Board, at: Square): number =>
  remembered(
    fields(board).reachers,
    key(at),
    () => board.theirs.filter((opponent) => canReach(opponent, at)).length
  );

const cover = (c: Context, at: Square): number =>
  (1 - c.w.threatCover) ** reachers(c.board, at);

interface Transfer {
  c: Context;
  carrier: Player;
  mate: Player;
}

function catchAt(
  { c, mate }: Transfer,
  at: Square,
  kind: "handoff" | "pass"
): Chance {
  const there = { ...mate, gridPosition: at };
  const state = c.board.gs.getState();
  const target = catchTarget(there, c.board.theirs, state, kind);
  return rerolled(mate, SkillType.CATCH, d6(target));
}

function handoffDelivery(transfer: Transfer, at: Square): Chance {
  const { c, carrier } = transfer;
  const catches = catchAt(transfer, at, "handoff");
  if (distance(carrier.gridPosition, at) === 1) return catches;
  const carry = carryOf(c.board, carrier);
  return Math.max(0, ...neighbours(at).map((s) => carry(s))) * catches;
}

function throwChance(c: Context, carrier: Player, at: Square): Chance {
  const range = passRange(carrier.gridPosition, at);
  if (!range) return 0;
  const state = c.board.gs.getState();
  const conditions = throwConditions(state, carrier, range.type);
  const target = passTarget(carrier, c.board.theirs, conditions, range);
  return rerolled(carrier, SkillType.PASS, d6(target));
}

function passDelivery(transfer: Transfer, at: Square): Chance {
  const { c, carrier, mate } = transfer;
  if (carrier.stats.PA <= 0 || !passRange(carrier.gridPosition, at)) return 0;
  const thrown = throwChance(c, carrier, at) * catchAt(transfer, at, "pass");
  const setPiece = holdsSetPiece(c.board)
    ? rerolled(carrier, SkillType.PASS, d6(SET_PIECE_ROLL)) *
      rerolled(mate, SkillType.CATCH, d6(SET_PIECE_ROLL))
    : 0;
  const clear = notIntercepted(c, carrier.gridPosition, at);
  return Math.max(thrown, setPiece) * clear;
}

function delivery(transfer: Transfer, at: Square): Chance {
  if (hasSkill(transfer.carrier.skills, SkillType.MY_BALL)) return 0;
  return Math.max(handoffDelivery(transfer, at), passDelivery(transfer, at));
}

const carrierThreat = (c: Context, carrier: Player, at: Square): Chance =>
  reachOf(c.board, carrier)(at) * cover(c, at);

function bestCarry(c: Context, carrier: Player): Chance {
  let best = carrierThreat(c, carrier, carrier.gridPosition);
  if (!c.available.get(carrier.id)?.has("move")) return best;
  for (const route of c.plainRoutes(carrier).values())
    if (route.chance >= c.w.safeMove)
      best = Math.max(best, route.chance * carrierThreat(c, carrier, route.to));
  return best;
}

function receiverThreat(transfer: Transfer): Field {
  const { c, mate } = transfer;
  const reach = reachOf(c.board, mate);
  return (at) => reach(at) * delivery(transfer, at) * cover(c, at);
}

interface TeamThreat {
  carrier: Player;
  of: ReadonlyMap<string, Chance>;
}

export const threatMates = (c: Context, carrier: Player): Player[] =>
  c.board.ours.filter(
    (p) => p.id !== carrier.id && standing(p) && canCarry(p)
  );

function readTeam(c: Context): TeamThreat | null {
  const carrier = carrierOf(c.board);
  if (carrier?.teamId !== c.board.us || c.board.turnsLeft === 0) return null;
  const of = new Map<string, Chance>([[carrier.id, bestCarry(c, carrier)]]);
  for (const mate of threatMates(c, carrier))
    of.set(mate.id, receiverThreat({ c, carrier, mate })(mate.gridPosition));
  return { carrier, of };
}

const teams = new WeakMap<Context, TeamThreat | null>();

const teamThreat = (c: Context): TeamThreat | null =>
  remembered(teams, c, () => readTeam(c));

function missedWithout(team: TeamThreat, ...ids: string[]): number {
  let missed = 1;
  for (const [other, chance] of team.of)
    if (!ids.includes(other)) missed *= 1 - chance;
  return missed;
}

export function threatCreated(c: Context, mate: Player): Chance {
  const team = teamThreat(c);
  if (!team) return 0;
  const { carrier, of } = team;
  const rest = missedWithout(team, carrier.id, mate.id);
  const waited = (of.get(mate.id) ?? 0) * cover(c, carrier.gridPosition);
  const kept = (1 - (of.get(carrier.id) ?? 0)) * (1 - waited);
  return rest * (kept - (1 - bestCarry(c, mate)));
}

export function addedThreat(c: Context, mate: Player): Field | null {
  const team = teamThreat(c);
  if (!team) return null;
  const missed = missedWithout(team, mate.id);
  const threat = receiverThreat({ c, carrier: team.carrier, mate });
  return (at) => missed * threat(at);
}
