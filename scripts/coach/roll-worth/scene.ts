import { GameConfig } from "../../../src/config/GameConfig";
import { teamRerollsLeft } from "../../../src/game/teamRerolls";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import {
  type Square,
  carrierOf,
  distance,
  firstBall,
  readBoard,
  toGoal,
} from "../../../src/simulation/ai/board";
import type { Player } from "../../../src/types/Player";

export type Side = 0 | 1;
type PerSide = readonly [number, number];

const NOWHERE = 31;

export interface Scene {
  turnsLeft: number;
  activeSide: number;
  acted: number;
  moveLeft: number;
  lead: PerSide;
  rerolls: PerSide;
  ball: Square | null;
  toGoal: PerSide;
  carrier: Pick<Player, "id"> | undefined;
  carrierSide: number;
}

function moveLeftOf(game: HeadlessGame): number {
  const { activePlayer, turn } = game.ctx.gameService.getState();
  const mover = activePlayer && game.ctx.gameService.getPlayerById(activePlayer.id);
  return mover ? mover.stats.MA - (turn.movementUsed.get(mover.id) ?? 0) : 0;
}

export function readScene(game: HeadlessGame): Scene {
  const [home, away] = [game.ctx.teams[0], game.ctx.teams[1]];
  const state = game.ctx.gameService.getState();
  const board = readBoard(game, home.id);
  const sideOf = (teamId: string | null | undefined) => [home.id, away.id].indexOf(teamId ?? "");
  const ball = firstBall(board);
  const at = ball.kind === "none" ? null : ball.at;
  const carrier = carrierOf(board);
  const goal = (teamId: string) => (at ? toGoal(board, at, teamId) + 1 : 0);
  const halves = state.turn.isHalf2 ? 1 : 2;
  const lead = (state.score[home.id] ?? 0) - (state.score[away.id] ?? 0);
  return {
    turnsLeft: halves * GameConfig.TURNS_PER_HALF - state.turn.turnNumber,
    activeSide: sideOf(state.activeTeamId),
    acted: state.turn.activatedPlayerIds.size,
    moveLeft: moveLeftOf(game),
    lead: [lead, -lead],
    rerolls: [teamRerollsLeft(state, home), teamRerollsLeft(state, away)],
    ball: at,
    toGoal: [goal(home.id), goal(away.id)],
    carrier,
    carrierSide: sideOf(carrier?.teamId),
  };
}

export interface Roll {
  side: Side;
  roll: string;
  chance: number;
  success: boolean;
  player: Pick<Player, "id" | "gridPosition"> | undefined;
}

const ROLLS = [
  "Pass",
  "Interception",
  "Knockdown",
  "Secure the Ball",
  "Pickup",
  "Rush",
  "Dodge",
  "Catch",
  "Jump",
  "Stray Pony",
  "Pro",
  "Really Stupid",
  "Bone Head",
  "Unchannelled Fury",
  "Take Root",
  "Bloodlust",
  "Animal Savagery",
  "Loner",
  "Hypnotic Gaze",
  "Squig Rage",
  "Steady Footing",
  "Landing",
  "Throw Team-mate",
  "Projectile Vomit",
  "Armor Check",
  "Foul Armour Roll",
  "Armour Roll",
  "Injury 8+",
  "Injury 10+",
  "Fall",
];

const kindOf = (roll: string) => {
  const at = ROLLS.indexOf(roll);
  return at === -1 ? ROLLS.length : at;
};

function possession({ carrierSide }: Scene, side: Side): number {
  if (carrierSide === -1) return 1;
  return carrierSide === side ? 2 : 0;
}

function ballDistance({ ball }: Scene, player: Roll["player"]): number {
  return ball && player?.gridPosition ? distance(player.gridPosition, ball) : NOWHERE;
}

export const FEATURES = {
  kind: (_, { roll }) => kindOf(roll),
  chance: (_, { chance }) => Math.round(chance * 36),
  carrier: ({ carrier }, { player }) => Number(player !== undefined && player.id === carrier?.id),
  ballDistance: (scene, { player }) => ballDistance(scene, player),
  turnsLeft: ({ turnsLeft }) => turnsLeft,
  lead: ({ lead }, { side }) => lead[side] + 3,
  possession: (scene, { side }) => possession(scene, side),
  ownTurn: ({ activeSide }, { side }) => Number(activeSide === side),
  ownGoal: (scene, { side }) => scene.toGoal[side],
  theirGoal: (scene, { side }) => scene.toGoal[side === 0 ? 1 : 0],
  acted: ({ acted }) => acted,
  moveLeft: ({ moveLeft }) => moveLeft,
  rerolls: ({ rerolls }, { side }) => rerolls[side],
} as const satisfies Record<string, (scene: Scene, roll: Roll) => number>;

const FEATURE_LIMIT = 31;

const inRange = (value: number) => Math.min(FEATURE_LIMIT, Math.max(0, Math.floor(value)));

export const viewOf = (scene: Scene, roll: Roll): number[] =>
  Object.values(FEATURES).map((read) => inRange(read(scene, roll)));
