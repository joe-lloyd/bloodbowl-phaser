import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { MatchSave } from "../../../src/headless/serialization";
import { GAME_TYPES } from "../../../src/game/variants/gameTypes";
import { activeRules } from "../../../src/game/variants/activeMatch";
import { isBigGuy } from "../../../src/game/rules/rosterLegality";
import { activations, type Activation } from "../../../src/simulation/ai/activations";
import { readBoard, type Board } from "../../../src/simulation/ai/board";
import { type EvaluationWeights, evaluate, features, FEATURES, handOverScore } from "../../../src/simulation/ai/evaluate";
import { HAND_OVER_WEIGHTS } from "../../../src/simulation/ai/evaluationWeights";
import { availableActions, createPlannerCoach, declarationIndex, noteFor, plannerWeights } from "../../../src/simulation/ai/planner";
import { setFloor } from "../../../src/simulation/ai/probeFloor";
import { sampleSeed } from "../../../src/simulation/ai/search";
import type { Weights } from "../../../src/simulation/ai/weights";
import { enumerateDecision, type DecisionPoint } from "../../../src/simulation/candidates";
import type { Coach } from "../../../src/simulation/coach";
import { createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import { optionKey } from "../../../src/simulation/telemetry";
import { GamePhase } from "../../../src/types/GameState";
import { PlayerStatus, type Player } from "../../../src/types/Player";
import { playerValue } from "../../../src/types/Team";
import { pairingFor } from "../action-coverage/play";
import { runSeeds } from "../seed-runner";
import { playOn } from "./playOn";

const { values } = parseArgs({
  options: {
    "game-type": { type: "string", default: "beach-bowl" },
    games: { type: "string", default: "64" },
    seed: { type: "string", default: "2410000" },
    workers: { type: "string", default: "4" },
    worker: { type: "boolean", default: false },
    out: { type: "string", default: "sim-results/foul-probe/out.json" },
    rosters: { type: "string", default: "Goblin,Snotling,Ogre,Gnome,Night Goblin,Elven Union" },
    "per-game": { type: "string", default: "2" },
    seeds: { type: "string", default: "16" },
  },
});

const gameType = GAME_TYPES.find((t) => t === values["game-type"]) ?? "beach-bowl";
const focus = new Set(values.rosters.split(","));
const perGame = Number(values["per-game"]);
const seeds = Number(values.seeds);

const STATUS = [PlayerStatus.ACTIVE, PlayerStatus.PRONE, PlayerStatus.STUNNED, PlayerStatus.KO, PlayerStatus.INJURED, PlayerStatus.DEAD, PlayerStatus.RESERVE, PlayerStatus.REMOVED];

function playerRow(board: Board, player: Player, serious: readonly string[]): number[] {
  const carrying = board.balls.some((b) => b.kind === "carried" && b.carrier.id === player.id);
  return [player.teamId === board.us ? 0 : 1, STATUS.indexOf(player.status), player.gridPosition ? 1 : 0, Math.round(playerValue(player) / 1000), player.stats.MA, player.stats.ST, player.stats.AG, player.stats.AV, carrying ? 1 : 0, serious.includes(player.id) ? 1 : 0, player.skills.length];
}

function rowOf(game: HeadlessGame, side: string) {
  const board = readBoard(game, side);
  const gs = game.ctx.gameService;
  const rival = board.rivals[0]?.team.id ?? "";
  const serious = gs.getState().seriousKnockoutIds ?? [];
  const f = features(board);
  const rules = activeRules();
  const players = [...(gs.getTeam(side)?.players ?? []), ...(gs.getTeam(rival)?.players ?? [])].map((p) => playerRow(board, p, serious));
  return {
    ourTurn: gs.getTurnNumber(side),
    theirTurn: gs.getTurnNumber(rival),
    half2: board.half2,
    lead: board.lead,
    cut: handOverScore(board),
    f: FEATURES.map((n) => Math.round(f[n] * 1e4) / 1e4),
    p: players,
    gl: [rules.turnsPerHalf, rules.setup.maxOnPitch, rules.injuryTables.short === "beach-bowl" ? 1 : 0, board.rerolls],
  };
}

const OLD_HAND_OVER: Record<string, number> = {
  bias: -0.1862, half2: -0.002273, turns: 0, lead: 0.07756, ours: 0.3792, oursTurns: 0, oursToGoal: -0.461,
  oursMarks: -0.0699, oursCorners: 0.005043, oursInReach: 0.2339, theirs: -0.5828, theirsTurns: 0,
  theirsToGoal: 0.6109, theirsMarkers: 0.07059, theirsInReach: -0.2206, loose: 0.01743, looseNearer: -0.04672,
  standingOurs: 0.0575, standingTheirs: -0.03499, outOurs: -0.04995, outTheirs: 0.08157, rerollsOurs: 0.02744,
  rerollsTheirs: -0.03942, leaderGap: 0, centre: 0,
};
const zeroed = Object.fromEntries(Object.keys(HAND_OVER_WEIGHTS).map((k) => [k, OLD_HAND_OVER[k] ?? 0])) as EvaluationWeights;
const oldScore = (b: Board) => evaluate(b, zeroed);

interface Root {
  save: MatchSave;
  us: string;
  roster: string;
  chosen: number;
}

const isFoul = (c: DecisionPoint["candidates"][number]) => {
  const command = c.commands[0];
  return command.type === "declare-action" && optionKey(command) === "declare:foul";
};

function liftedFoul(game: HeadlessGame, point: DecisionPoint, w: Weights): Activation | undefined {
  const board = readBoard(game, point.teamId);
  setFloor(-1e9);
  const list = activations({ board, w, available: availableActions(point.candidates) });
  setFloor(0);
  return list.find((plan) => plan.action === "foul" && plan.intent.kind === "foul" && !isBigGuy(plan.player.keywords) && declarationIndex(point.candidates, plan) >= 0);
}

function collecting(inner: Coach, rosterOf: (team: string) => string, slots: Map<string, { seen: number; roots: Root[] }>, rng: ReturnType<typeof createCoachRng>): Coach {
  return {
    name: inner.name,
    async choose(ctx) {
      const { game, point } = ctx;
      const roster = rosterOf(point.teamId);
      const choice = await inner.choose(ctx);
      const atRest = point.phase === GamePhase.PLAY && !point.pending && !game.ctx.gameService.getState().activePlayer;
      if (!atRest || !focus.has(roster) || !point.candidates.some(isFoul)) return choice;
      if (point.candidates[choice.index]?.commands[0].type !== "end-turn") return choice;
      if (!liftedFoul(game, point, plannerWeights({ game, point }, {}))) return choice;
      const slot = slots.get(point.teamId) ?? { seen: 0, roots: [] };
      slots.set(point.teamId, slot);
      slot.seen++;
      const root = { save: game.matchSave(), us: point.teamId, roster, chosen: choice.index };
      if (slot.roots.length < perGame) slot.roots.push(root);
      else {
        const i = rng.int(slot.seen);
        if (i < perGame) slot.roots[i] = root;
      }
      return choice;
    },
  };
}

async function judge(root: Root, seed: number) {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  const w = plannerWeights({ game, point }, {});
  const foul = liftedFoul(game, point, w);
  if (!foul) return null;
  const foulIndex = declarationIndex(point.candidates, foul);
  const state = game.ctx.gameService.getState();
  const options = [
    { index: root.chosen, plan: undefined },
    { index: foulIndex, plan: foul },
  ];
  const runs = [];
  for (let j = 0; j < seeds; j++) {
    for (const [k, opening] of options.entries()) {
      const played = await playOn({ root: { save: root.save, since: [] }, us: root.us, opening, seed: sampleSeed(seed, j) }, { scorers: [oldScore, handOverScore], row: rowOf });
      const cutRow = played.rows.find((r) => r.kind === "cut" || r.kind === "stop")?.row ?? null;
      const cutting = played.cutKind === "hand-over" || played.cutKind === "early";
      const earlyCut = cutting ? played.cuts[0] : played.today;
      const now = cutting || played.cutKind === "drive" ? played.cuts[1] : played.today;
      runs.push({ k, j, cut: played.cuts[0], today: played.today, earlyCut, now, cutKind: played.cutKind, halfLead: played.halfLead, finalLead: played.finalLead, cutRow });
    }
  }
  return { roster: root.roster, turn: state.turn.turnNumber, half: state.turn.isHalf2 ? 2 : 1, note: noteFor(foul), value: foul.value, runs };
}

async function play(seed: number) {
  const rosters = pairingFor(seed);
  if (!rosters.some((r) => focus.has(r))) return { seed, skipped: true };
  const slots = new Map<string, { seen: number; roots: Root[] }>();
  const rng = createCoachRng(seed);
  const rosterOf = (team: string) => (team === "team1" ? rosters[0] : rosters[1]);
  await runMatch({ seed, rosters, gameType, coaches: [collecting(createPlannerCoach(), rosterOf, slots, rng), collecting(createPlannerCoach(), rosterOf, slots, rng)] });
  const boards = [];
  let k = 0;
  for (const [, slot] of slots) for (const root of slot.roots) boards.push(await judge(root, sampleSeed(seed, k++)));
  return { seed, rosters, boards: boards.filter(Boolean) };
}

await runSeeds({
  entry: new URL(import.meta.url).pathname,
  args: process.argv.slice(2),
  label: "foul-probe",
  out: values.out,
  first: Number(values.seed),
  games: Number(values.games),
  workers: Number(values.workers),
  worker: values.worker,
  settings: { gameType, rosters: values.rosters, perGame, seeds },
  play,
  merge: (files) => JSON.stringify(files.map((f) => JSON.parse(readFileSync(f, "utf8")))),
});
