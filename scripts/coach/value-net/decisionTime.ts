import { appendFileSync } from "node:fs";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import {
  GAME_TYPES,
  type GameType,
} from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import type { Coach, CoachContext } from "../../../src/simulation/coach";
import { readBoard } from "../../../src/simulation/ai/board";
import { handOverScore } from "../../../src/simulation/ai/evaluate";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import {
  BUDGETS,
  createSearchCoach,
  withoutDeadline,
} from "../../../src/simulation/ai/search";
import { createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import { GamePhase } from "../../../src/types/GameState";
import { labInventory } from "../policy-lab/teams";
import { flag } from "./flag";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const SCORER_CALLS = 2000;

interface Settings {
  out: string;
  every: number;
  label: string;
}

interface Timed {
  gameType: GameType;
  seed: number;
  root: number;
}

function searchable({
  game,
  point,
}: Pick<CoachContext, "game" | "point">): boolean {
  if (point.phase !== GamePhase.PLAY || point.candidates.length < 2)
    return false;
  return (
    point.pending !== null || !game.ctx.gameService.getState().activePlayer
  );
}

function scorerMicros(context: CoachContext): number {
  const board = readBoard(context.game, context.point.teamId);
  const started = performance.now();
  for (let i = 0; i < SCORER_CALLS; i++) handOverScore(board);
  return ((performance.now() - started) * 1000) / SCORER_CALLS;
}

async function timeHard(
  context: CoachContext,
  at: Timed,
  settings: Settings
): Promise<void> {
  const coach = createSearchCoach({ budget: withoutDeadline(BUDGETS.hard) });
  const rng = createCoachRng((at.seed ^ (at.root * 7919)) >>> 0);
  const started = performance.now();
  const choice = await coach.choose({ ...context, rng });
  const ms = performance.now() - started;
  const row = {
    tree: settings.label,
    ...at,
    kind: context.point.pending ? "answer" : "declare",
    ms: Math.round(ms * 10) / 10,
    pick: choice.index,
    scorerUs: Math.round(scorerMicros(context) * 100) / 100,
  };
  appendFileSync(settings.out, JSON.stringify(row) + "\n");
}

function timing(
  settings: Settings,
  at: Omit<Timed, "root">,
  counter: { n: number }
): Coach {
  const planner = createPlannerCoach();
  return {
    name: "planner-timed",
    async choose(context) {
      if (searchable(context) && counter.n++ % settings.every === 0)
        await timeHard(context, { ...at, root: counter.n }, settings);
      return planner.choose(context);
    },
  };
}

async function playGame(
  settings: Settings,
  gameType: GameType,
  seed: number
): Promise<void> {
  const pick = createCoachRng(seed);
  const variants = labInventory(gameType);
  const [home, away] = [pick.pick(variants), pick.pick(variants)].map((v, i) =>
    stabilizeIds(structuredClone(v.team), `team${String(i + 1)}`)
  );
  if (!home || !away) throw new Error("No lab teams for this game type");
  const { venues } = gameTypeRules(gameType);
  const format = { gameType, venue: venues[seed % venues.length] ?? venues[0] };
  const game = new HeadlessGame({
    seed,
    teams: [home, away],
    startingPhase: GamePhase.SETUP,
    format,
  });
  const counter = { n: 0 };
  const coach = timing(settings, { gameType, seed }, counter);
  await runMatch({
    seed,
    rosters: [home.rosterName, away.rosterName],
    coaches: [coach, coach],
    game,
  });
}

const args = process.argv.slice(2);
const settings: Settings = {
  out: flag(args, "out", "sim-results/decision-time.jsonl"),
  every: Number(flag(args, "every", "6")),
  label: flag(args, "label", "tree"),
};
const games = Number(flag(args, "games", "2"));
const firstSeed = Number(flag(args, "seed", "3857900000"));
for (const gameType of GAME_TYPES) {
  for (let seed = firstSeed; seed < firstSeed + games; seed++) {
    await playGame(settings, gameType, seed);
    process.stderr.write(`done ${gameType} ${String(seed)}\n`);
  }
}
