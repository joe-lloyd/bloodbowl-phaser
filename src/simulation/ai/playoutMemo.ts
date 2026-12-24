import type { GameFork, HeadlessGame } from "../../headless/HeadlessGame";
import type { HeadlessCommand } from "../../headless/protocol";
import { planIdentity } from "./activations";
import { GamePhase } from "../../types/GameState";
import type { Player } from "../../types/Player";
import type { Team } from "../../types/Team";
import type { RetainedPlan } from "./planner";

interface Remembered {
  commands: readonly HeadlessCommand[];
  plan: RetainedPlan | undefined;
  next?: number;
}

export interface Trail {
  from: Remembered | null;
  dice: number;
  draws: number;
}

export interface PlayoutMemo {
  readonly choices: Map<number, Remembered>;
  readonly names: Map<string, number>;
  fresh: number;
  hits: number;
}

export const createPlayoutMemo = (): PlayoutMemo => ({
  choices: new Map(),
  names: new Map(),
  fresh: 0,
  hits: 0,
});

export function createTurnMemo(): (root: GameFork) => PlayoutMemo {
  const held = { turn: "", memo: createPlayoutMemo() };
  return ({ save }) => {
    const { isHalf2, turnNumber, teamId } = save.snapshot.turn;
    const turn = [save.rng.initialSeed, isHalf2, turnNumber, teamId].join(":");
    if (held.turn !== turn) {
      held.turn = turn;
      held.memo = createPlayoutMemo();
    }
    return held.memo;
  };
}

const SAME_ALL_MATCH: ReadonlySet<string> = new Set([
  "artRoster",
  "artPosition",
  "playerName",
  "positionName",
  "number",
  "keywords",
  "teamId",
  "baseStats",
  "primary",
  "secondary",
  "level",
  "playerKind",
  "advancements",
  "characteristicAdvances",
  "pendingAdvancementRoll",
  "cost",
  "teamValue",
  "timesKeptFromDraft",
  "seasons",
  "careerStats",
  "veteran",
  "teamCaptain",
  "hydrationWarning",
  "appearance",
  "name",
  "coachName",
  "rosterName",
  "colors",
  "emblem",
  "maxRosterSize",
  "formations",
  "treasury",
  "startingTreasury",
  "rerollCost",
  "firstMatchPlayedAt",
  "seedMetadata",
  "activeCompetitionId",
  "draftRuleset",
  "gameType",
  "recordedFixtureIds",
  "playedGames",
  "departed",
  "advancementMode",
  "advancementModeLocked",
  "matchedPlayAllocations",
  "draftInducements",
  "draftHistory",
  "pendingDevelopment",
  "computerCoached",
  "computerTemplateId",
  "league",
  "favouredOf",
  "club",
  "pendingRedraft",
  "trophy",
] satisfies (keyof Player | keyof Team)[]);
const NOT_THE_SQUAD: ReadonlySet<string> = new Set([
  ...SAME_ALL_MATCH,
  "players",
]);
const NOT_THE_SKILLS: ReadonlySet<string> = new Set([
  ...SAME_ALL_MATCH,
  "skills",
]);

const TAG = {
  integer: 1,
  number: 2,
  text: 3,
  yes: 4,
  no: 5,
  missing: 6,
  none: 7,
  list: 8,
  record: 9,
  map: 10,
  set: 11,
  end: 12,
  plan: 13,
  free: 14,
  opaque: 15,
} as const;

interface Hash {
  a: number;
  b: number;
  readonly memo: PlayoutMemo;
}

const rotate = (word: number, by: number) => (word << by) | (word >>> (32 - by));

function lane(hash: number, word: number, [m1, m2]: readonly [number, number]) {
  const k = Math.imul(rotate(Math.imul(word, m1), 15), m2);
  return (Math.imul(rotate(hash ^ k, 13), 5) + 0xe6_54_6b_64) | 0;
}

const LANE_A = [0xcc_9e_2d_51, 0x1b_87_35_93] as const;
const LANE_B = [0x85_eb_ca_77, 0xc2_b2_ae_3d] as const;

function mix(hash: Hash, word: number): void {
  hash.a = lane(hash.a, word, LANE_A);
  hash.b = lane(hash.b, word, LANE_B);
}

function settle(word: number): number {
  let h = Math.imul(word ^ (word >>> 16), 0x85_eb_ca_6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2_b2_ae_35);
  return (h ^ (h >>> 16)) >>> 0;
}

function intern(memo: PlayoutMemo, name: string): number {
  let id = memo.names.get(name);
  if (id === undefined) memo.names.set(name, (id = memo.names.size));
  return id;
}

function mixNumber(hash: Hash, value: number): void {
  if (Number.isSafeInteger(value) && Math.abs(value) < 0x40_00_00_00) {
    mix(hash, TAG.integer);
    mix(hash, value);
  } else {
    mix(hash, TAG.number);
    mix(hash, intern(hash.memo, String(value)));
  }
}

function mixFresh(hash: Hash): void {
  mix(hash, TAG.opaque);
  mix(hash, hash.memo.fresh++);
}

function mixValue(hash: Hash, value: unknown): void {
  switch (typeof value) {
    case "number":
      mixNumber(hash, value);
      break;
    case "string":
      mix(hash, TAG.text);
      mix(hash, intern(hash.memo, value));
      break;
    case "boolean":
      mix(hash, value ? TAG.yes : TAG.no);
      break;
    case "undefined":
      mix(hash, TAG.missing);
      break;
    case "object":
      mixObject(hash, value);
      break;
    case "bigint":
    case "function":
    case "symbol":
      mixFresh(hash);
      break;
  }
}

function mixItems(hash: Hash, tag: number, items: Iterable<unknown>): void {
  mix(hash, tag);
  for (const item of items) mixValue(hash, item);
  mix(hash, TAG.end);
}

function mixRecord(
  hash: Hash,
  value: object,
  without?: ReadonlySet<string>
): void {
  mix(hash, TAG.record);
  for (const name in value) {
    if (without?.has(name)) continue;
    const inner: unknown = Reflect.get(value, name);
    mix(hash, intern(hash.memo, name));
    mixValue(hash, inner);
  }
  mix(hash, TAG.end);
}

function mixObject(hash: Hash, value: object | null): void {
  if (value === null) mix(hash, TAG.none);
  else if (Array.isArray(value)) mixItems(hash, TAG.list, value);
  else if (value instanceof Set) mixItems(hash, TAG.set, value);
  else if (value instanceof Map) mixItems(hash, TAG.map, value.entries());
  else mixRecord(hash, value);
}

function mixPlayer(hash: Hash, player: Player): void {
  mixRecord(hash, player, NOT_THE_SKILLS);
  mix(hash, player.skills.length);
  for (const { type, parameter } of player.skills) {
    mix(hash, intern(hash.memo, type));
    if (parameter !== undefined) mixValue(hash, parameter);
  }
}

function mixTeam(hash: Hash, team: Team): void {
  mixRecord(hash, team, NOT_THE_SQUAD);
  for (const player of team.players) mixPlayer(hash, player);
  mix(hash, TAG.end);
}

function readsStoredPlan(game: HeadlessGame): boolean {
  const state = game.ctx.gameService.getState();
  return (
    game.pendingDecision() !== null ||
    state.phase !== GamePhase.PLAY ||
    state.activePlayer !== null
  );
}

function mixPlan(hash: Hash, plan: RetainedPlan | undefined): void {
  if (!plan) {
    mix(hash, TAG.free);
    return;
  }
  const { memo } = hash;
  const { activation } = plan;
  const { intent } = activation;
  mix(hash, TAG.plan);
  mix(hash, intern(memo, planIdentity(activation)));
  mix(hash, intern(memo, plan.turn));
  mix(hash, intern(memo, plan.possession));
  mixValue(hash, "route" in intent ? intent.route?.chance : undefined);
  mixValue(hash, plan.turnLeft);
}

const diceSeen = (game: HeadlessGame) => game.ctx.rng.getSeed();

export function markTrail(
  trail: Trail,
  from: Remembered | null,
  now: { game: HeadlessGame; draws: number }
): void {
  trail.from = from;
  trail.dice = diceSeen(now.game);
  trail.draws = now.draws;
}

export function nextKey(
  trail: Trail,
  now: { game: HeadlessGame; draws: number },
  key: () => number
): number {
  const { from } = trail;
  const certain =
    from !== null &&
    trail.draws === now.draws &&
    trail.dice === diceSeen(now.game);
  if (!certain) return key();
  from.next ??= key();
  return from.next;
}

export function positionKey(
  memo: PlayoutMemo,
  game: HeadlessGame,
  plan: RetainedPlan | undefined
): number {
  const hash: Hash = { a: 0x81_1c_9d_c5, b: 0x1b_87_35_93, memo };
  const gs = game.ctx.gameService;
  mixValue(hash, gs.getState());
  for (const team of game.ctx.teams) mixTeam(hash, team);
  mixValue(hash, gs.captureTurnManagerState());
  mixValue(hash, game.pendingDecision());
  mixPlan(hash, readsStoredPlan(game) ? plan : undefined);
  return settle(hash.a) * 0x20_00_00 + (settle(hash.b) >>> 11);
}
