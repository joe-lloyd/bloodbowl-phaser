import { writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { readGameType } from "../../../src/game/variants/gameTypes";
import { BUDGETS, createSearchCoach } from "../../../src/simulation/ai/search";
import { REPLY_MODEL } from "../../../src/simulation/ai/replyModelWeights";
import { type Coach, type CoachContext } from "../../../src/simulation/coach";
import { createCoachRng } from "../../../src/simulation/rng";
import { GamePhase } from "../../../src/types/GameState";
import { playStudyGame } from "../catalogue-study/play";
import { labGame } from "./labGame";

const { values } = parseArgs({
  options: {
    games: { type: "string", default: "1" },
    seed: { type: "string", default: "1" },
    out: { type: "string", default: "sim-results/learned-reply-speed.json" },
    "game-type": { type: "string", default: "sevens" },
  },
});
const gameType = readGameType(values["game-type"]);
const out = path.resolve(values.out);
const budget = { samples: BUDGETS.hard.samples, options: BUDGETS.hard.options };

interface Tally {
  searches: number;
  same: number;
  fullMs: number;
  learnedMs: number;
}

const emptyTally = (): Tally => ({ searches: 0, same: 0, fullMs: 0, learnedMs: 0 });

function kindOf(context: CoachContext): "declare" | "answer" | "planner" {
  const { game, point } = context;
  if (point.phase !== GamePhase.PLAY) return "planner";
  if (point.pending) return "answer";
  return game.ctx.gameService.getState().activePlayer ? "planner" : "declare";
}

async function timed(coach: Coach, context: CoachContext, seed: number) {
  const started = performance.now();
  const choice = await coach.choose({ ...context, rng: createCoachRng(seed) });
  return { index: choice.index, choice, ms: performance.now() - started };
}

function shadowed(tallies: Record<string, Tally>): Coach {
  const full = createSearchCoach({ name: "hard", budget });
  const learned = createSearchCoach({
    name: "hard-learned",
    budget,
    reply: { kind: "learned", model: REPLY_MODEL },
  });
  let decision = 0;
  return {
    name: "hard",
    async choose(context) {
      const seed = ++decision;
      const kind = kindOf(context);
      const a = await timed(full, context, seed);
      const b = await timed(learned, context, seed);
      const tally = (tallies[kind] ??= emptyTally());
      tally.searches++;
      tally.same += a.index === b.index ? 1 : 0;
      tally.fullMs += a.ms;
      tally.learnedMs += b.ms;
      return a.choice;
    },
  };
}

async function play(seed: number) {
  const { job, teams } = labGame(gameType, seed);
  const tallies: Record<string, Tally> = {};
  await playStudyGame(job, path.dirname(out), teams, [
    shadowed(tallies),
    shadowed(tallies),
  ]);
  return { seed, gameType, rosters: teams.map((t) => t.rosterName), tallies };
}

const results = [];
const firstSeed = Number(values.seed);
for (let seed = firstSeed; seed < firstSeed + Number(values.games); seed++) {
  results.push(await play(seed));
  writeFileSync(out, JSON.stringify(results));
}
