import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { DesperateMeasure } from "../../../src/game/inducements/desperateMeasures";
import { type GameType, isGameType } from "../../../src/game/variants/gameTypes";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { createSimGame, runMatch } from "../../../src/simulation/runMatch";
import { pairingFor } from "../action-coverage/play";

const { values } = parseArgs({
  options: {
    "game-type": { type: "string", default: "sevens" },
    games: { type: "string", default: "32" },
    seed: { type: "string", default: "1" },
    out: { type: "string", default: "sim-results/pass-probe/measures.json" },
  },
});

const PRE_MATCH_COMMANDS = 12;

async function setPieceHeld(gameType: GameType, seed: number): Promise<boolean[]> {
  const rosters = pairingFor(seed);
  const game = createSimGame(seed, rosters, 3, "sevens-lineup", gameType);
  await runMatch({
    seed,
    rosters,
    coaches: [createPlannerCoach(), createPlannerCoach()],
    gameType,
    game,
    maxCommands: PRE_MATCH_COMMANDS,
  });
  const measures = game.ctx.gameService.getState().matchInducements?.measures ?? {};
  return game.ctx.teams.map((team) => (measures[team.id] ?? []).some((held) => held.measure === DesperateMeasure.SET_PIECE));
}

const gameType = values["game-type"];
if (!isGameType(gameType)) throw new Error(`unknown game type "${gameType}"`);
const out: Record<string, boolean[]> = {};
const first = Number(values.seed);
for (let seed = first; seed < first + Number(values.games); seed++)
  out[`${gameType}/${String(seed)}`] = await setPieceHeld(gameType, seed);
writeFileSync(values.out, JSON.stringify(out));
