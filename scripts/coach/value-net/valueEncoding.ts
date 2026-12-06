import { GameConfig } from "../../../src/config/GameConfig";
import { teamRerollsLeft } from "../../../src/game/teamRerolls";
import {
  DEFAULT_GAME_TYPE,
  GAME_TYPES,
  type GameType,
} from "../../../src/game/variants/gameTypes";
import { PITCH_LAYOUTS, VENUES } from "../../../src/game/variants/pitchLayouts";
import {
  PlayerCondition,
  PlayerStatus,
  hasCondition,
  hasTackleZone,
} from "../../../src/types/Player";
import { SkillType, hasSkill } from "../../../src/types/Skills";
import {
  type Board,
  type FieldPlayer,
  type Square,
  distance,
  frameOf,
  pitchCentre,
  standing,
  stepsToScore,
} from "../../../src/simulation/ai/board";

const ENCODED_SKILLS = [
  SkillType.BLOCK,
  SkillType.DODGE,
  SkillType.SURE_HANDS,
  SkillType.GUARD,
  SkillType.TACKLE,
  SkillType.MIGHTY_BLOW,
  SkillType.SURE_FEET,
  SkillType.SPRINT,
  SkillType.CATCH,
  SkillType.PASS,
  SkillType.STAND_FIRM,
  SkillType.CLAWS,
  SkillType.FRENZY,
  SkillType.WRESTLE,
  SkillType.SIDESTEP,
  SkillType.HORNS,
  SkillType.JUGGERNAUT,
  SkillType.LEAP,
  SkillType.STRIP_BALL,
  SkillType.STUNTY,
  SkillType.BIG_HAND,
  SkillType.EXTRA_ARMS,
  SkillType.BONE_HEAD,
  SkillType.REALLY_STUPID,
  SkillType.DIVING_TACKLE,
  SkillType.SHADOWING,
  SkillType.PRO,
  SkillType.FEND,
  SkillType.NO_BALL,
  SkillType.TENTACLES,
  SkillType.DAUNTLESS,
  SkillType.PREHENSILE_TAIL,
  SkillType.THICK_SKULL,
  SkillType.REGENERATION,
  SkillType.BALL_AND_CHAIN,
  SkillType.SECRET_WEAPON,
  SkillType.DISTURBING_PRESENCE,
  SkillType.ON_THE_BALL,
  SkillType.TITCHY,
  SkillType.BREAK_TACKLE,
] as const;

export const SLOTS_PER_TEAM = 8;
const SLOT_FIELDS = 21;
export const SLOT_SIZE = SLOT_FIELDS + ENCODED_SKILLS.length;
const ENCODED_VENUES = VENUES.filter((venue) => venue !== "deathbowl");
const BALL_FIELDS = 6;
const MATCH_FIELDS = 10;
export const GLOBAL_SIZE =
  GAME_TYPES.length + ENCODED_VENUES.length + BALL_FIELDS + MATCH_FIELDS;
const ENCODING_SIZE = GLOBAL_SIZE + 2 * SLOTS_PER_TEAM * SLOT_SIZE;
const FAR = 25;
const LEAD_OFFSET = 8;

export function encodedGameType(board: Board): GameType | undefined {
  const played = board.gs.getState().gameType ?? DEFAULT_GAME_TYPE;
  return GAME_TYPES.find((type) => type === played);
}

interface Lens {
  board: Board;
  along: (s: Square) => number;
  across: (s: Square) => number;
  ball: Square | undefined;
  trapdoors: readonly Square[];
}

function lensOf(board: Board): Lens {
  const frame = frameOf(board, board.us);
  const sideways = frame.heading === "+x" || frame.heading === "-x";
  const first = board.balls[0];
  const venue = board.gs.getState().venue;
  return {
    board,
    along: (s) => stepsToScore(frame, s),
    across: (s) => (sideways ? s.y : s.x),
    ball: first.kind === "none" ? undefined : first.at,
    trapdoors: venue ? PITCH_LAYOUTS[venue].trapdoors : [],
  };
}

const clampByte = (value: number) =>
  Math.max(0, Math.min(255, Math.round(value)));

function nearestTo(at: Square, players: readonly FieldPlayer[]): number {
  return Math.min(
    FAR,
    ...players.filter(standing).map((p) => distance(p.gridPosition, at))
  );
}

const within = (at: Square, players: readonly FieldPlayer[], reach: number) =>
  players.filter((p) => standing(p) && distance(p.gridPosition, at) <= reach)
    .length;

const STATUS_BITS = [
  PlayerStatus.ACTIVE,
  PlayerStatus.PRONE,
  PlayerStatus.STUNNED,
] as const;

const OUT = new Set<PlayerStatus>([
  PlayerStatus.KO,
  PlayerStatus.INJURED,
  PlayerStatus.DEAD,
]);

interface Side {
  friends: readonly FieldPlayer[];
  enemies: readonly FieldPlayer[];
}

function slotFields(lens: Lens, player: FieldPlayer, { friends, enemies }: Side): number[] {
  const at = player.gridPosition;
  const { stats } = player;
  return [
    1,
    lens.along(at),
    lens.across(at),
    stats.MA,
    stats.ST,
    stats.AG,
    stats.PA,
    stats.AV,
    ...STATUS_BITS.map((status) => (player.status === status ? 1 : 0)),
    holdsBall(lens, player) ? 1 : 0,
    enemies.filter((e) => hasTackleZone(e) && distance(e.gridPosition, at) === 1).length,
    hasTackleZone(player) ? 1 : 0,
    lens.ball ? Math.min(FAR, distance(lens.ball, at)) : FAR,
    within(at, enemies, 3),
    within(at, enemies, 6),
    within(at, friends, 1) - (standing(player) ? 1 : 0),
    nearestTo(at, enemies),
    hasCondition(player, PlayerCondition.ROOTED) ? 1 : 0,
    lens.trapdoors.some((t) => distance(t, at) <= 1) ? 1 : 0,
  ];
}

function holdsBall(lens: Lens, player: FieldPlayer): boolean {
  return lens.board.balls.some(
    (ball) => ball.kind === "carried" && ball.carrier.id === player.id
  );
}

function slotBytes(lens: Lens, player: FieldPlayer, side: Side): number[] {
  return [
    ...slotFields(lens, player, side),
    ...ENCODED_SKILLS.map((skill) => (hasSkill(player.skills, skill) ? 1 : 0)),
  ];
}

function teamSlots(lens: Lens, team: readonly FieldPlayer[], enemies: readonly FieldPlayer[]): number[] {
  const side = { friends: team, enemies };
  const focus = lens.ball ?? pitchCentre();
  const ordered = [...team].sort(
    (a, b) =>
      distance(a.gridPosition, focus) - distance(b.gridPosition, focus) ||
      (a.id < b.id ? -1 : Number(a.id > b.id))
  );
  const bytes: number[] = [];
  for (let slot = 0; slot < SLOTS_PER_TEAM; slot++) {
    const player = ordered[slot];
    bytes.push(
      ...(player
        ? slotBytes(lens, player, side)
        : Array.from({ length: SLOT_SIZE }, () => 0))
    );
  }
  return bytes;
}

const outOf = (board: Board, team: string) =>
  (board.gs.getTeam(team)?.players ?? []).filter((p) => OUT.has(p.status))
    .length;

function ballBytes(lens: Lens): number[] {
  const first = lens.board.balls[0];
  const ours = first.kind === "carried" && first.carrier.teamId === lens.board.us;
  const theirs = first.kind === "carried" && !ours;
  return [
    ours ? 1 : 0,
    theirs ? 1 : 0,
    first.kind === "loose" ? 1 : 0,
    first.kind === "none" ? 1 : 0,
    lens.ball ? lens.along(lens.ball) : 0,
    lens.ball ? lens.across(lens.ball) : 0,
  ];
}

function turnsLeft(board: Board, team: string): number {
  return Math.max(0, GameConfig.TURNS_PER_HALF - board.gs.getTurnNumber(team));
}

function globalBytes(lens: Lens): number[] {
  const { board } = lens;
  const state = board.gs.getState();
  const rival = board.rivals[0]?.team;
  const them = rival?.id ?? "";
  return [
    ...GAME_TYPES.map((type) => (state.gameType === type ? 1 : 0)),
    ...ENCODED_VENUES.map((venue) => (state.venue === venue ? 1 : 0)),
    ...ballBytes(lens),
    GameConfig.PITCH_WIDTH,
    GameConfig.PITCH_HEIGHT,
    board.half2 ? 1 : 0,
    turnsLeft(board, board.us),
    turnsLeft(board, them),
    board.lead + LEAD_OFFSET,
    board.rerolls,
    rival ? teamRerollsLeft(state, rival) : 0,
    outOf(board, board.us),
    outOf(board, them),
  ];
}

export function encodeBoard(board: Board): Uint8Array {
  const lens = lensOf(board);
  const values = [
    ...globalBytes(lens),
    ...teamSlots(lens, board.ours, board.theirs),
    ...teamSlots(lens, board.theirs, board.ours),
  ];
  if (values.length !== ENCODING_SIZE)
    throw new RangeError(`Encoded ${String(values.length)} values, expected ${String(ENCODING_SIZE)}`);
  return Uint8Array.from(values, clampByte);
}
