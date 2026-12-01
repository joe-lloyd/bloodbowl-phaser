import { STANDARD_VARIETY } from "../../../src/simulation/ai/gamePlans";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { rostersFor } from "../../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../../src/simulation/fourSeat";
import { runMatch } from "../../../src/simulation/runMatch";
import { emptyUsage, type TeamTelemetry } from "../../../src/simulation/telemetry";
import { GamePhase } from "../../../src/types/GameState";
import { type CoverageGameType, pairingFor } from "../action-coverage/play";
import { emptyLog, type ProbedMatch, type ProbedTeam, type TeamLog } from "./observations";
import { createProbe, type ProbeSettings } from "./probe";

const standard = () => createPlannerCoach({ name: "standard", variety: STANDARD_VARIETY });

function probed(rosters: readonly string[], settings: ProbeSettings) {
  const logs = rosters.map((roster) => emptyLog(roster));
  const coaches = logs.map((log, side) => createProbe(standard(), log, { ...settings, seed: settings.seed * 4 + side }));
  return { logs, coaches };
}

const teams = (logs: readonly TeamLog[], telemetry: readonly TeamTelemetry[]): ProbedTeam[] =>
  logs.map((log, side) => ({
    log,
    telemetry: telemetry[side] ?? { ...emptyUsage(), held: [], actions: {} },
  }));

async function fourSeat(seed: number, settings: ProbeSettings): Promise<ProbedMatch> {
  const rosters = rostersFor(seed);
  const { logs, coaches } = probed(rosters, { ...settings, samples: 0, hard: false });
  const [a, b, c, d] = coaches;
  if (!a || !b || !c || !d) throw new Error("A Deathbowl match needs four coaches");
  const run = await runFourSeatMatch({ seed, rosters, coaches: [a, b, c, d] });
  return {
    gameType: "deathbowl",
    seed,
    completed: run.final.phase === GamePhase.GAME_OVER,
    compared: false,
    teams: teams(logs, run.telemetry),
  };
}

export async function probeMatch(gameType: CoverageGameType, seed: number, settings: ProbeSettings): Promise<ProbedMatch> {
  if (gameType === "deathbowl") return fourSeat(seed, settings);
  const rosters = pairingFor(seed);
  const { logs, coaches } = probed(rosters, settings);
  const [home, away] = coaches;
  if (!home || !away) throw new Error("A match needs two coaches");
  const recording = await runMatch({ seed, rosters, coaches: [home, away], gameType });
  return {
    gameType,
    seed,
    completed: recording.final.phase === GamePhase.GAME_OVER,
    compared: settings.samples > 0,
    teams: teams(logs, recording.telemetry ?? []),
  };
}
