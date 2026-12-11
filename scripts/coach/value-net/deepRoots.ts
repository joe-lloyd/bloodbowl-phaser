import { appendFileSync } from "node:fs";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import type { GameType } from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import type { Coach } from "../../../src/simulation/coach";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import { GamePhase } from "../../../src/types/GameState";
import { labInventory } from "../policy-lab/teams";
import { flag } from "./flag";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const TYPES: readonly GameType[] = ["sevens", "street-bowl", "gutter-bowl", "beach-bowl"];

const args = process.argv.slice(2);
const out = flag(args, "out", "sim-results/deep-time/roots.jsonl");
const every = Number(flag(args, "every", "5"));
const games = Number(flag(args, "games", "3"));
const firstSeed = Number(flag(args, "seed", "3675000000"));

function recording(gameType: GameType, seed: number): Coach {
  const planner = createPlannerCoach();
  let n = 0;
  return {
    name: "planner-roots",
    async choose(context) {
      const { game, point } = context;
      const declaring =
        point.phase === GamePhase.PLAY &&
        !point.pending &&
        point.candidates.length > 1 &&
        !game.ctx.gameService.getState().activePlayer;
      if (declaring && n++ % every === 0)
        appendFileSync(out, JSON.stringify({ gameType, seed, root: n, teamId: point.teamId, save: game.matchSave() }) + "\n");
      return planner.choose(context);
    },
  };
}

for (const gameType of TYPES)
  for (let seed = firstSeed; seed < firstSeed + games; seed++) {
    const pick = createCoachRng(seed);
    const variants = labInventory(gameType);
    const [home, away] = [pick.pick(variants), pick.pick(variants)].map((v, i) =>
      stabilizeIds(structuredClone(v.team), `team${String(i + 1)}`)
    );
    if (!home || !away) throw new Error("No lab teams for this game type");
    const { venues } = gameTypeRules(gameType);
    const format = { gameType, venue: venues[seed % venues.length] ?? venues[0] };
    const game = new HeadlessGame({ seed, teams: [home, away], startingPhase: GamePhase.SETUP, format });
    const coach = recording(gameType, seed);
    await runMatch({ seed, rosters: [home.rosterName, away.rosterName], coaches: [coach, coach], game });
    process.stderr.write(`roots ${gameType} ${String(seed)}\n`);
  }
