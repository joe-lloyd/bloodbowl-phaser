import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../../src/types/GameState";
import { type PlayerPlacement } from "../../../src/types/Scenario";
import { PlayerStatus, type Player } from "../../../src/types/Player";
import { SkillType, getSkill } from "../../../src/types/Skills";
import { GameEventNames } from "../../../src/types/events";
import { BOARDS, type Board, type Body } from "./boards";
import { forecastBomb, type Square, squareKey, successChance } from "./model";

const BOMBER_STATS = { MA: 5, ST: 1, AG: 3, PA: 4, AV: 6 };
const LINEMAN_STATS = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 };
const BOMBER_ID = "team1-player-1";

const arg = (name: string, fallback: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};

const placement = (body: Body): PlayerPlacement => ({
  playerIndex: body.index,
  x: body.at.x,
  y: body.at.y,
  stats: LINEMAN_STATS,
  ...(body.status && { status: body.status }),
  ...(body.hasBall && { hasBall: true as const }),
});

function build(board: Board, seed: number): HeadlessGame {
  const game = new HeadlessGame({
    seed,
    scenario: {
      id: `bomb-study-${board.name}`,
      name: board.name,
      description: board.note,
      setup: {
        team1Placements: [
          { playerIndex: 0, x: board.bomber.x, y: board.bomber.y, stats: BOMBER_STATS },
          ...board.bodies.filter((b) => b.team === 1).map(placement),
        ],
        team2Placements: board.bodies.filter((b) => b.team === 2).map(placement),
        activeTeam: "team1",
        turn: 3,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
  for (const team of game.ctx.teams)
    for (const player of team.players) player.skills = player.id === BOMBER_ID ? [getSkill(SkillType.BOMBARDIER)] : [];
  return game;
}

const placed = (game: HeadlessGame): Player[] =>
  game.ctx.teams.flatMap((t) => t.players).filter((p) => p.gridPosition !== undefined);

interface Tally {
  trials: number;
  fumble: number;
  intercepted: number;
  caught: number;
  turnover: number;
  firstLanding: Record<string, number>;
  explodedAt: Record<string, number>;
  hit: Record<string, number>;
  down: Record<string, number>;
  odd: Record<string, number>;
}

const bump = (record: Record<string, number>, key: string) => {
  record[key] = (record[key] ?? 0) + 1;
};

async function answerDecisions(game: HeadlessGame, tally: Tally): Promise<void> {
  for (let guard = 0; guard < 20; guard++) {
    const pending = game.pendingDecision();
    if (!pending) return;
    if (pending.type === "interception") {
      const service = game.ctx.gameService;
      const ranked = [...pending.candidates].sort(
        (a, b) =>
          successChance(service.getPlayerById(b.playerId)?.stats.AG ?? 7, b.modifier) -
          successChance(service.getPlayerById(a.playerId)?.stats.AG ?? 7, a.modifier)
      );
      await game.execute({ type: "choose-interception", ...(ranked[0] && { playerId: ranked[0].playerId }) });
    } else if (pending.type === "apothecary") {
      await game.execute({ type: "use-apothecary", accept: false });
    } else {
      bump(tally.odd, `pending:${pending.type}`);
      return;
    }
  }
}

async function trial(board: Board, aim: Square, seed: number, tally: Tally): Promise<void> {
  const game = build(board, seed);
  const before = new Map(placed(game).map((p) => [p.id, p.status]));
  const bus = game.ctx.eventBus;
  const throws: Square[] = [];
  let exploded: Square | null = null;
  let interceptedFirst = false;
  let caught = false;
  let turnover = false;
  const hit = new Set<string>();
  bus.on(GameEventNames.BombThrown, (d) => throws.push(d.to));
  bus.on(GameEventNames.BombExploded, (d) => {
    exploded ??= { x: d.x, y: d.y };
  });
  bus.on(GameEventNames.ArmorRolled, (d) => hit.add(d.playerId));
  bus.on(GameEventNames.UI_Turnover, () => {
    turnover = true;
  });
  bus.on(GameEventNames.DiceRoll, (d) => {
    if (d.resultState !== "success") return;
    if (d.rollType.startsWith("Interception") && throws.length === 0) interceptedFirst = true;
    if (d.rollType.startsWith("Catch") && throws.length === 1 && !interceptedFirst) caught = true;
  });
  const declared = await game.execute({ type: "declare-action", playerId: BOMBER_ID, action: "throwBomb" });
  if (!declared.ok) {
    bump(tally.odd, "declare-refused");
    return;
  }
  const thrown = await game.execute({ type: "throw-bomb", throwerId: BOMBER_ID, x: aim.x, y: aim.y });
  if (!thrown.ok) {
    bump(tally.odd, "throw-refused");
    return;
  }
  await answerDecisions(game, tally);
  tally.trials++;
  const first = throws[0];
  if (interceptedFirst) tally.intercepted++;
  else if (first) bump(tally.firstLanding, squareKey(first));
  else tally.fumble++;
  if (caught) tally.caught++;
  if (turnover) tally.turnover++;
  if (exploded) bump(tally.explodedAt, squareKey(exploded));
  else bump(tally.odd, "no-explosion");
  for (const id of hit) bump(tally.hit, id);
  for (const p of placed(game).concat(game.ctx.teams.flatMap((t) => t.players).filter((p) => !p.gridPosition && before.has(p.id)))) {
    if (before.get(p.id) === PlayerStatus.ACTIVE && (p.status !== PlayerStatus.ACTIVE || !p.gridPosition)) bump(tally.down, p.id);
  }
}

const toRecord = (map: Map<string, number>) => Object.fromEntries(map);

async function runBoard(board: Board, shard: { index: number; count: number }, trials: number) {
  const rows = [];
  for (const [aimIndex, aim] of board.aims.entries()) {
    if (aimIndex % shard.count !== shard.index) continue;
    const tally: Tally = { trials: 0, fumble: 0, intercepted: 0, caught: 0, turnover: 0, firstLanding: {}, explodedAt: {}, hit: {}, down: {}, odd: {} };
    const started = Date.now();
    for (let t = 0; t < trials; t++) await trial(board, aim, 1_000_000 * (aimIndex + 1) + t, tally);
    const model = forecastBomb(build(board, 1).ctx.gameService, BOMBER_ID, aim);
    rows.push({
      aim,
      engine: tally,
      model: { ...model, firstLanding: toRecord(model.firstLanding), explodedAt: toRecord(model.explodedAt), hit: toRecord(model.hit) },
      ms: Date.now() - started,
    });
    console.log(`${board.name} ${squareKey(aim)} ${String(tally.trials)} trials in ${String(Date.now() - started)} ms`);
  }
  return rows;
}

async function main() {
  const [index = 0, count = 1] = arg("shard", "0/1").split("/").map(Number);
  const out = arg("out", "sim-results/bomb-study");
  const only = arg("board", "all");
  const trialsOverride = Number(arg("trials", "0"));
  mkdirSync(out, { recursive: true });
  for (const board of BOARDS) {
    if (only !== "all" && board.name !== only) continue;
    const rows = await runBoard(board, { index, count }, trialsOverride || board.trials);
    const layout = placed(build(board, 1)).map((p) => ({ id: p.id, teamId: p.teamId, at: p.gridPosition, status: p.status }));
    writeFileSync(join(out, `${board.name}-${String(index)}of${String(count)}.json`), JSON.stringify({ board, layout, rows }, null, 1));
  }
}

await main();
