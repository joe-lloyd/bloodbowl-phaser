import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { PlayerCondition, PlayerStatus, type Player } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";
import {
  type MatchFormat,
  withMatchFormat,
} from "../../src/game/variants/activeMatch";
import { isStandableSquare } from "../../src/game/rules/pitchSquares";
import { GameConfig } from "../../src/config/GameConfig";
import {
  type Board,
  onField,
  projectBoard,
  readBoard,
} from "../../src/simulation/ai/board";
import { routesFor, withTeamReroll } from "../../src/simulation/ai/routes";
import { reachWithJumps } from "../../src/game/validators/jumpReach";
import * as legacy from "./legacy/routes";
import { reachWithJumps as legacyReach } from "./legacy/jumpReach";
import { BEACH, MARKET, SEVENS, SEWER, STREET } from "../utils/pitchGame";

const SKILLS = [
  SkillType.DODGE,
  SkillType.SURE_FEET,
  SkillType.LEAP,
  SkillType.POGO,
  SkillType.TITCHY,
  SkillType.STUNTY,
  SkillType.TWO_HEADS,
  SkillType.PREHENSILE_TAIL,
  SkillType.TACKLE,
  SkillType.BREAK_TACKLE,
  SkillType.SURE_HANDS,
  SkillType.VERY_LONG_LEGS,
  SkillType.BIG_HAND,
  SkillType.EXTRA_ARMS,
  SkillType.SPRINT,
  SkillType.DISTURBING_PRESENCE,
  SkillType.LONER,
];

const GRIPS = [...SKILLS, SkillType.DIVING_TACKLE, SkillType.TENTACLES];

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Rng = () => number;

const pick = <T,>(rng: Rng, items: readonly T[]): T => {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error("Nothing to pick");
  return item;
};

function openSquares(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < GameConfig.PITCH_HEIGHT; y++)
    for (let x = 0; x < GameConfig.PITCH_WIDTH; x++)
      if (isStandableSquare({ x, y })) out.push({ x, y });
  return out;
}

function placement(
  rng: Rng,
  skillPool: readonly SkillType[],
  at: { x: number; y: number }
) {
  const status = pick(rng, [
    ...Array.from({ length: 5 }, () => PlayerStatus.ACTIVE),
    PlayerStatus.PRONE,
    PlayerStatus.STUNNED,
  ]);
  const skills = skillPool.filter(() => rng() < 0.12);
  return {
    ...at,
    status,
    skills,
    stats: { MA: 3 + Math.floor(rng() * 7), AG: 2 + Math.floor(rng() * 4) },
    ...(rng() < 0.1 && { conditions: [PlayerCondition.DISTRACTED] }),
  };
}

function randomGame(
  format: MatchFormat,
  seed: number,
  skillPool: readonly SkillType[]
): HeadlessGame {
  const rng = random(seed);
  const squares = withMatchFormat(format, openSquares).sort(() => rng() - 0.5);
  const take = () => squares.pop() ?? { x: 0, y: 0 };
  const team = (): PlayerPlacement[] =>
    Array.from({ length: 7 }, (_, playerIndex) => ({
      playerIndex,
      ...placement(rng, skillPool, take()),
    }));
  const team1Placements = team();
  const team2Placements = team();
  const carried = rng() < 0.3;
  const first = team1Placements[0];
  if (carried && first) team1Placements[0] = { ...first, status: PlayerStatus.ACTIVE, hasBall: true };
  return new HeadlessGame({
    seed,
    format,
    scenario: {
      id: "flat-routes",
      name: "Flat routes",
      description: "",
      setup: {
        team1Roster: pick(rng, [RosterName.HUMAN, RosterName.GOBLIN, RosterName.SKAVEN]),
        team2Roster: pick(rng, [RosterName.ORC, RosterName.LIZARDMEN, RosterName.HALFLING]),
        team1Placements,
        team2Placements,
        ...(!carried && { ballPosition: take() }),
        activeTeam: "team1",
        turn: 3,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: Math.floor(rng() * 2), team2: 0 },
      },
    },
  });
}

interface RouteFields {
  to: unknown;
  path: unknown;
  squares: number;
  rolls: unknown;
  chance: number;
}

const fields = (routes: ReadonlyMap<number, RouteFields>) =>
  JSON.stringify(
    [...routes].map(([cell, r]) => [cell, r.to, r.path, r.squares, r.rolls, r.chance])
  );

function compareRoutes(board: Board, extraUsed: number): number {
  let compared = 0;
  for (const player of board.ours) {
    for (const securing of [false, true]) {
      const args = { board, player, securing, extraUsed };
      const before = legacy.routesFor(args);
      const after = routesFor(args);
      expect(fields(after)).toBe(fields(before));
      expect(fields(withTeamReroll(after, player))).toBe(
        fields(legacy.withTeamReroll(before, player))
      );
      compared += before.size;
    }
  }
  return compared;
}

function projected(board: Board, rng: Rng, movers: readonly Board["ours"][number][]): Board {
  const mover = pick(rng, movers);
  const free = openSquares().filter((at) => board.occupant[at.y * GameConfig.PITCH_WIDTH + at.x] === undefined);
  return projectBoard(board, [{ player: mover, at: pick(rng, free) }]);
}

function staleMarks(board: Board): number {
  try {
    return compareRoutes(board, 1);
  } catch (error) {
    if (error instanceof RangeError) return 0;
    throw error;
  }
}

function compareReach(game: HeadlessGame, rng: Rng): number {
  const everyone = game.ctx.teams.flatMap((team) => team.players.filter(onField));
  for (const player of everyone) {
    const others: Player[] = everyone.filter((p) => p.id !== player.id);
    const mover = { ...player, stats: { ...player.stats, MA: Math.floor(rng() * 9) } };
    const search = { player: mover, start: player.gridPosition, others };
    expect(JSON.stringify(reachWithJumps(search))).toBe(JSON.stringify(legacyReach(search)));
  }
  return everyone.length;
}

const FORMATS = { SEVENS, STREET, BEACH, MARKET, SEWER };

const POOLS = { "": SKILLS, " gripping": GRIPS };

describe("flat route search", () => {
  const cases = Object.entries(FORMATS).flatMap(([name, format]) =>
    Object.entries(POOLS).map(([grip, pool]) => ({ name, format, grip, pool }))
  );
  for (const { name, format, grip, pool } of cases) {
    it(`returns the old routes and jump reach on random${grip} ${name} boards`, () => {
      let routes = 0;
      let reaches = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const game = randomGame(format, seed * 7919, pool);
        const rng = random(seed);
        withMatchFormat(format, () => {
          const board = readBoard(game, "team1");
          routes += compareRoutes(board, seed % 3);
          routes += compareRoutes(projected(board, rng, board.ours), 0);
          routes += staleMarks(projected(board, rng, board.theirs));
          reaches += compareReach(game, rng);
        });
      }
      expect(routes).toBeGreaterThan(5000);
      expect(reaches).toBeGreaterThan(300);
    });
  }
});
