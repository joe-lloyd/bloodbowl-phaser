import { hasTackleZone } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { catchTarget } from "../../game/rules/rollPreview";
import { holdsMeasure } from "../../game/inducements/matchInducements";
import { DesperateMeasure } from "../../game/inducements/desperateMeasures";
import { byCodeUnit } from "../../game/core/order";
import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  canCarry,
  CORNERS,
  carrierOf,
  cornersHeld,
  distance,
  key,
  neighbours,
  onPitch,
  pitchHeight,
  pitchWidth,
  standing,
  toGoal,
} from "./board";
import {
  type Chance,
  CERTAIN,
  IMPOSSIBLE,
  d6,
  passRoll,
  rollChance,
  withReroll,
} from "./chance";
import { type PassAccuracy, passAccuracy, straysOf } from "./throwSpots";
import { PASS_TYPES, passRange } from "./passRange";
import { type Lane, interceptOdds, laneOdds } from "./interception";
import { SET_PIECE_ROLL } from "./setPieceRolls";
import { type Mover, type Side, legOdds, moverOf } from "./deepMoves";
import { type Reachers, reachersOf } from "./deepReachers";
import { recentOn } from "./boardMemo";
import { launchOdds } from "./deepLaunch";

interface Cage {
  markers: number;
  holders: readonly Player[];
  free: readonly Square[];
}

interface Source {
  thrower: Player;
  ready: Chance;
  walk: number;
}

interface Catches {
  pass: Chance;
  handoff: Chance;
}

interface Outlook {
  p: Chance;
  hands: Catches;
  dodges: 0 | 1;
}

export interface DeepRead extends Side {
  zones: Uint8Array;
  movers: Map<string, Mover>;
  lane: Lane;
  carrierMarked: boolean;
  layout: string;
  sources: readonly Source[] | null;
  card: Chance;
  reachers: Reachers;
  cage: Cage | null;
  base: Chance | null;
  plans: Map<string, Chance>;
  keeps: Map<string, Chance>;
  others: Map<string, Chance>;
  hands: Map<string, Catches>;
  deliveries: Map<number, Delivery> | null;
  accuracy: Map<number, PassAccuracy>;
}

function cached<K, V>(memo: Map<K, V>, id: K, make: () => V): V {
  const known = memo.get(id);
  if (known !== undefined) return known;
  const made = make();
  memo.set(id, made);
  return made;
}

function mover(read: DeepRead, player: Player): Mover {
  const known = read.movers.get(player.id);
  if (known) return known;
  const made = moverOf(read.board, player);
  read.movers.set(player.id, made);
  return made;
}

function deepRange(read: DeepRead, player: Player): number {
  const m = mover(read, player);
  return m.ma + m.rushes;
}

function zonesOf(rivals: readonly Player[]): Uint8Array {
  const zones = new Uint8Array(pitchWidth() * pitchHeight());
  for (const o of rivals)
    if (hasTackleZone(o))
      for (const s of neighbours(o.gridPosition))
        zones[key(s)] = (zones[key(s)] ?? 0) + 1;
  return zones;
}

const markersAt = (read: Pick<DeepRead, "zones">, at: Square): number =>
  at.x >= 0 && at.y >= 0 && at.x < pitchWidth() && at.y < pitchHeight()
    ? (read.zones[key(at)] ?? 0)
    : 0;

interface Spot {
  player: Player;
  at: Square;
}

function runFrom(read: DeepRead, { player, at }: Spot, dodges: 0 | 1) {
  const squares = toGoal(read.board, at, read.team);
  return squares === 0 ? 1 : legOdds(mover(read, player), { squares, dodges });
}

interface Walk {
  from: Square;
  steps: number;
}

function towards(read: DeepRead, { from, steps }: Walk, to: Square): Square {
  let at = from;
  for (let step = 0; step < steps && distance(at, to) > 1; step++) {
    const next = {
      x: at.x + Math.sign(to.x - at.x),
      y: at.y + Math.sign(to.y - at.y),
    };
    if (markersAt(read, next) > 0) break;
    at = next;
  }
  return at;
}

const rerolled = (player: Player, skill: SkillType, chance: Chance) =>
  hasSkill(player.skills, skill) ? withReroll(chance) : chance;

const CELLS = 4096;
const BANDS = 8;

interface Throw {
  by: string;
  aimed: Chance;
  card: Chance;
}

interface Target {
  to: Square;
  mate: Player;
}

function throwTo(read: DeepRead, source: Source, { to, mate }: Target): Throw {
  const walk = { from: source.thrower.gridPosition, steps: source.walk };
  const from = towards(read, walk, to);
  const range = passRange(from, to);
  const by = source.thrower.id;
  if (!range) return { by, aimed: 0, card: 0 };
  const thrower = { ...source.thrower, gridPosition: from };
  const aimed = { thrower, mate, aim: to, range, opponents: read.rivals };
  const slot = (read.sources?.indexOf(source) ?? 0) * CELLS + key(from);
  const band = PASS_TYPES.indexOf(range.type) * BANDS - range.modifier;
  const odds = cached(read.accuracy, slot * BANDS * BANDS + band, () =>
    passAccuracy(read.board, aimed)
  );
  const strays = straysOf(read.board, aimed, odds.inaccurate);
  const works = hasSkill(thrower.skills, SkillType.PASS) ? CERTAIN : IMPOSSIBLE;
  const roll = passRoll(thrower, odds.target, strays);
  const reaches = source.ready * laneOdds(read.lane, from, to);
  return {
    by,
    aimed: reaches * rollChance(roll, works),
    card: reaches * read.card,
  };
}

const gives = (carrier: Player) => !hasSkill(carrier.skills, SkillType.MY_BALL);

function walkBeside(read: DeepRead, to: Square): Chance {
  const { carrier } = read;
  const m = mover(read, carrier);
  const walk = { from: carrier.gridPosition, steps: m.ma + m.rushes };
  const end = towards(read, walk, to);
  if (distance(end, to) > 1) return 0;
  const squares = distance(carrier.gridPosition, end);
  const dodges = squares > 0 && read.carrierMarked ? 1 : 0;
  return legOdds(m, { squares, dodges });
}

type Origin = "pass" | "handoff";

function catchOf(read: Side, player: Player, origin: Origin): Chance {
  const state = read.board.gs.getState();
  const roll = d6(catchTarget(player, read.rivals, state, origin));
  return rerolled(player, SkillType.CATCH, roll);
}

function handsAt(read: DeepRead, player: Player, at: Square): Catches {
  const there = { ...player, gridPosition: at };
  return {
    pass: catchOf(read, there, "pass"),
    handoff: catchOf(read, there, "handoff"),
  };
}

const handsWith = (read: DeepRead, player: Player, markers: number) =>
  cached(read.hands, `${player.id}|${String(markers)}`, () =>
    handsFor(read, player, markers)
  );

function handsFor(read: DeepRead, player: Player, markers: number): Catches {
  const steady = hasSkill(player.skills, SkillType.NERVES_OF_STEEL);
  const shift = steady ? 0 : markers;
  const state = read.board.gs.getState();
  const roll = (origin: Origin) =>
    rerolled(
      player,
      SkillType.CATCH,
      d6(catchTarget(player, [], state, origin) + shift)
    );
  return { pass: roll("pass"), handoff: roll("handoff") };
}

const FACES = 6;

const downChance = (player: Player): Chance =>
  (1 +
    (hasSkill(player.skills, SkillType.DODGE) ? 0 : 1) +
    (hasSkill(player.skills, SkillType.BLOCK) ? 0 : 1)) /
  FACES;

interface Receiver {
  player: Player;
  open: Catches;
  marked: Catches;
  down: Chance;
}

const receiverOf = (read: DeepRead, player: Player): Receiver => ({
  player,
  open: handsWith(read, player, 0),
  marked: handsWith(read, player, 1),
  down: downChance(player),
});

function outlooks(read: DeepRead, r: Receiver, at: Square): Outlook[] {
  const marked = markersAt(read, at) > 0;
  if (read.timing === "now")
    return [
      { p: 1, hands: handsAt(read, r.player, at), dodges: marked ? 1 : 0 },
    ];
  const open = marked ? 0 : read.reachers.open(at);
  const standing = read.reachers.standing(at, r.down);
  return [
    { p: open, hands: r.open, dodges: 0 },
    { p: Math.max(0, standing - open), hands: r.marked, dodges: 1 },
  ];
}

interface Delivery {
  hand: Chance;
  throws: readonly Throw[];
}

const deliveryKey = (read: DeepRead, { to, mate }: Target) =>
  hasSkill(mate.skills, SkillType.DIVING_CATCH)
    ? key(to) + CELLS * (1 + read.own.findIndex((p) => p.id === mate.id))
    : key(to);

const deliveryTo = (read: DeepRead, target: Target): Delivery =>
  cached(deliveriesFor(read), deliveryKey(read, target), () => ({
    hand: gives(read.carrier) ? walkBeside(read, target.to) : 0,
    throws: sourcesFor(read).map((source) => throwTo(read, source, target)),
  }));

function carried(player: Player, delivery: Delivery, hands: Catches): Chance {
  let best = delivery.hand * hands.handoff;
  for (const t of delivery.throws)
    if (t.by !== player.id) best = Math.max(best, t.aimed * hands.pass, t.card);
  return best;
}

interface Place {
  r: Receiver;
  at: Square;
}

function added(read: DeepRead, { r, at }: Place, other: Chance) {
  const spot = { player: r.player, at };
  if (runFrom(read, spot, 0) === 0) return 0;
  const delivery = deliveryTo(read, { to: at, mate: r.player });
  let sum = 0;
  for (const view of outlooks(read, r, at)) {
    const run = runFrom(read, spot, view.dodges);
    const plan = run * carried(r.player, delivery, view.hands);
    sum += view.p * Math.max(0, plan - other);
  }
  return sum;
}

const receivers = (read: Side) =>
  read.own.filter(
    (p) => p.id !== read.carrier.id && standing(p) && canCarry(p)
  );

export const deepReachable = (read: DeepRead, player: Player, at: Square) =>
  toGoal(read.board, at, read.team) <= deepRange(read, player);

function planOf(read: DeepRead, player: Player): Chance {
  const known = read.plans.get(player.id);
  if (known !== undefined) return known;
  const at = player.gridPosition;
  const plan = deepReachable(read, player, at)
    ? added(read, { r: receiverOf(read, player), at }, 0)
    : 0;
  read.plans.set(player.id, plan);
  return plan;
}

const otherThan = (read: DeepRead, player: Player): Chance =>
  cached(read.others, player.id, () => otherFor(read, player));

function otherFor(read: DeepRead, player: Player): Chance {
  let best = baseFor(read);
  for (const mate of receivers(read))
    if (mate.id !== player.id) best = Math.max(best, planOf(read, mate));
  return best;
}

export function deepValues(
  read: DeepRead,
  player: Player,
  spots: readonly Square[]
): Chance[] {
  const r = receiverOf(read, player);
  const keep = keepFor(read, player);
  const other = otherThan(read, player);
  return spots.map((at) => keep * added(read, { r, at }, other));
}

export function deepCeiling(read: DeepRead, player: Player): Chance {
  const hands = handsWith(read, player, 0);
  const best = Math.max(hands.pass, hands.handoff, read.card);
  return keepFor(read, player) * Math.max(0, best - otherThan(read, player));
}

function relay(read: DeepRead, thrower: Player): Source {
  const marked = markersAt(read, thrower.gridPosition) > 0;
  return {
    thrower,
    ready:
      walkBeside(read, thrower.gridPosition) *
      catchOf(read, thrower, "handoff"),
    walk: marked ? 0 : mover(read, thrower).ma,
  };
}

const relayScore = (source: Source) =>
  source.ready * d6(source.thrower.stats.PA + 1);

const RELAYS = 2;

function sourcesOf(read: DeepRead): Source[] {
  const { carrier } = read;
  if (!gives(carrier)) return [];
  const relays = read.own
    .filter((p) => p.id !== carrier.id && standing(p) && canCarry(p))
    .filter((p) => p.stats.PA > 0)
    .map((p) => relay(read, p))
    .filter((source) => source.ready > 0)
    .sort(
      (a, b) =>
        relayScore(b) - relayScore(a) || byCodeUnit(a.thrower.id, b.thrower.id)
    )
    .slice(0, RELAYS);
  if (carrier.stats.PA <= 0) return relays;
  const walk = read.carrierMarked ? 0 : mover(read, carrier).ma;
  return [{ thrower: carrier, ready: 1, walk }, ...relays];
}

function cageOf(read: DeepRead): Cage {
  const at = read.carrier.gridPosition;
  const free = CORNERS.map(([dx, dy]) => ({
    x: at.x + dx,
    y: at.y + dy,
  })).filter((s) => onPitch(s) && read.board.occupant[key(s)] === undefined);
  const corner = (p: Player) => cornersHeld([p], at) === 1;
  return {
    markers: markersAt(read, at),
    holders: read.own.filter((p) => corner(p)),
    free,
  };
}

const keepFor = (read: DeepRead, player: Player): Chance =>
  cached(read.keeps, player.id, () => keepOf(read, player));

function keepOf(read: DeepRead, player: Player): Chance {
  if (read.timing === "now") return 1;
  const corners = cageFor(read);
  const { markers, holders } = corners;
  const held = holders.filter((p) => p.id !== player.id);
  const free =
    held.length < holders.length
      ? [...corners.free, player.gridPosition]
      : corners.free;
  const fills = (mate: Player) =>
    mate.id !== player.id &&
    free.some((s) => distance(mate.gridPosition, s) <= mover(read, mate).ma);
  const fillers = read.helpers.filter((mate) => fills(mate)).length;
  const cage = held.length + Math.min(free.length, fillers);
  const exposed = cage >= 3 ? 0 : 1 - cage / 4;
  const down = downChance(read.carrier);
  const near = (1 - down) ** markers;
  const all = read.reachers.standing(read.carrier.gridPosition, down);
  return near * (all / near) ** exposed;
}

function baseOf(read: DeepRead): Chance {
  const { carrier } = read;
  const dodges = read.carrierMarked ? 1 : 0;
  const run = runFrom(
    read,
    { player: carrier, at: carrier.gridPosition },
    dodges
  );
  const landed = (squares: number) =>
    legOdds(mover(read, carrier), { squares, dodges: 0 });
  return Math.max(run, launchOdds(read, landed));
}

const SET_PIECE_PLAN = d6(SET_PIECE_ROLL) ** 2;

function interceptOf(side: Side): (o: Player) => Chance {
  const odds = interceptOdds([...side.own], side.board.gs.getState());
  const known = new Map<string, Chance>();
  return (o) => cached(known, o.id, () => odds(o));
}

function cardOf(side: Side): Chance {
  const state = side.board.gs.getState();
  return holdsMeasure(state, side.team, DesperateMeasure.SET_PIECE)
    ? SET_PIECE_PLAN
    : 0;
}

const LAYOUTS = 8;
const recentReachers = recentOn<Reachers>(LAYOUTS);
const recentDeliveries = recentOn<Map<number, Delivery>>(LAYOUTS);

const placeOf = (p: Player) =>
  `${p.id}@${String(p.gridPosition.x)},${String(p.gridPosition.y)}:${p.status}:${(p.conditions ?? []).map((c) => c.type).join("+")}`;

const layoutOf = (side: Side) =>
  `${side.team}|${side.timing}|${String(side.mark)}|${side.board.weather}|${side.rivals.map((p) => placeOf(p)).join(";")}`;

const sourceOf = (s: Source) =>
  `${placeOf(s.thrower)}:${String(s.ready)}:${String(s.walk)}`;

const sourcesFor = (read: DeepRead) => (read.sources ??= sourcesOf(read));
const cageFor = (read: DeepRead) => (read.cage ??= cageOf(read));
const baseFor = (read: DeepRead) => (read.base ??= baseOf(read));

function deliveriesFor(read: DeepRead): Map<number, Delivery> {
  if (read.deliveries) return read.deliveries;
  const sources = sourcesFor(read)
    .map((s) => sourceOf(s))
    .join(";");
  const id = `${read.layout}|${placeOf(read.carrier)}|${String(read.card)}|${sources}`;
  return (read.deliveries ??= recentDeliveries(
    read.board.gs,
    id,
    () => new Map()
  ));
}

const zonesFor = (side: Side): Uint8Array =>
  side.team === side.board.us
    ? new Uint8Array(
        side.board.marks.buffer,
        side.board.marks.byteOffset,
        side.board.marks.byteLength
      )
    : zonesOf(side.rivals);

function readSide(side: Side): DeepRead {
  const layout = layoutOf(side);
  const zones = zonesFor(side);
  return {
    ...side,
    layout,
    zones,
    movers: new Map(),
    lane: { interceptors: side.rivals, odds: interceptOf(side) },
    carrierMarked: markersAt({ zones }, side.carrier.gridPosition) > 0,
    sources: null,
    card: cardOf(side),
    reachers: recentReachers(side.board.gs, layout, () => reachersOf(side)),
    cage: null,
    base: null,
    plans: new Map(),
    keeps: new Map(),
    others: new Map(),
    hands: new Map(),
    deliveries: null,
    accuracy: new Map(),
  };
}

const reads = new WeakMap<Board, Map<string, DeepRead>>();

function deepRead(side: Side): DeepRead {
  let known = reads.get(side.board);
  if (!known) reads.set(side.board, (known = new Map<string, DeepRead>()));
  const helpers = side.helpers.map((p) => p.id).join(",");
  const id = `${side.team}|${side.timing}|${String(side.mark)}|${helpers}`;
  const found = known.get(id);
  if (found) return found;
  const made = readSide(side);
  known.set(id, made);
  return made;
}

export interface Ours {
  board: Board;
  mark: number;
  helpers: readonly Player[];
}

export function ourDeep({ board, mark, helpers }: Ours): DeepRead | null {
  const carrier = carrierOf(board);
  if (carrier?.teamId !== board.us) return null;
  return deepRead({
    board,
    team: board.us,
    own: board.ours,
    rivals: board.theirs,
    carrier,
    helpers,
    timing: "after-their-turn",
    mark,
  });
}

export function theirDeep(board: Board, mark: number): DeepRead | null {
  const carrier = carrierOf(board);
  if (!carrier || carrier.teamId === board.us) return null;
  return deepRead({
    board,
    team: carrier.teamId,
    own: board.theirs.filter((p) => p.teamId === carrier.teamId),
    rivals: board.ours,
    carrier,
    helpers: [],
    timing: "now",
    mark,
  });
}

export function deepFeature(read: DeepRead | null): number {
  if (!read) return 0;
  let best = 0;
  for (const mate of receivers(read))
    if (deepReachable(read, mate, mate.gridPosition))
      best = Math.max(
        best,
        keepFor(read, mate) *
          added(
            read,
            { r: receiverOf(read, mate), at: mate.gridPosition },
            baseFor(read)
          )
      );
  return best;
}
