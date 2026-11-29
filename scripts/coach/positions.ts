import { type Coach } from "../../src/simulation/coach";
import { features } from "../../src/simulation/ai/evaluate";
import { POINTS_PER_TOUCHDOWN, readBoard } from "../../src/simulation/ai/board";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { BLOCKING } from "../../src/simulation/commands/run";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { createCoachRng } from "../../src/simulation/rng";
import { runMatch } from "../../src/simulation/runMatch";
import { GamePhase } from "../../src/types/GameState";
import { RosterName } from "../../src/types/Team";

console.log = () => {};
console.info = () => {};
console.debug = () => {};
console.warn = () => {};

interface Seen {
  seat: number;
  f: ReturnType<typeof features>;
}

interface Played {
  complete: boolean;
  tallies: readonly number[];
  unit: number;
}

function noting(seen: Seen[], seat: number): Coach {
  const planner = createPlannerCoach();
  let lastTurn = "";
  return {
    name: "planner",
    async choose(context) {
      const { game, point } = context;
      const state = game.ctx.gameService.getState();
      const turn = `${String(state.turn.isHalf2)}:${String(state.turn.turnNumber)}:${point.teamId}`;
      if (
        point.phase === GamePhase.PLAY &&
        state.activeTeamId === point.teamId &&
        turn !== lastTurn
      ) {
        lastTurn = turn;
        seen.push({ seat, f: features(readBoard(game, point.teamId)) });
      }
      return planner.choose(context);
    },
  };
}

const pairsFrom = (firstSeed: number) => {
  const rosters = Object.values(RosterName);
  const pick = createCoachRng(firstSeed);
  return async (seed: number, seen: Seen[]): Promise<Played> => {
    const recording = await runMatch({
      seed,
      rosters: [pick.pick(rosters), pick.pick(rosters)],
      coaches: [noting(seen, 0), noting(seen, 1)],
    });
    return {
      complete:
        recording.final.phase === GamePhase.GAME_OVER &&
        recording.findings.every((f) => f.kind === "rejected-candidate"),
      tallies: recording.final.score,
      unit: 1,
    };
  };
};

async function playFourSeats(seed: number, seen: Seen[]): Promise<Played> {
  const run = await runFourSeatMatch({
    seed,
    rosters: rostersFor(seed),
    coaches: [
      noting(seen, 0),
      noting(seen, 1),
      noting(seen, 2),
      noting(seen, 3),
    ],
  });
  return {
    complete:
      run.final.phase === GamePhase.GAME_OVER &&
      run.findings.every((f) => !BLOCKING.has(f.kind)),
    tallies: run.points,
    unit: POINTS_PER_TOUCHDOWN,
  };
}

function finalLead({ tallies, unit }: Played, seat: number): number {
  const own = tallies[seat] ?? 0;
  const rivals = tallies.filter((_, at) => at !== seat);
  const rivalMean = rivals.reduce((sum, t) => sum + t, 0) / rivals.length;
  return (own - rivalMean) / unit;
}

function parseArgs(args: readonly string[]) {
  const [first = "", count = "", format = "sevens"] = args;
  const firstSeed = Number(first);
  const games = Number(count);
  const known = format === "sevens" || format === "deathbowl";
  if (
    !Number.isSafeInteger(firstSeed) ||
    !Number.isSafeInteger(games) ||
    games < 1 ||
    !known
  )
    throw new Error(
      "usage: positions.ts <firstSeed> <games> [sevens|deathbowl]"
    );
  const play = format === "deathbowl" ? playFourSeats : pairsFrom(firstSeed);
  return { firstSeed, games, play };
}

async function main() {
  const { firstSeed, games, play } = parseArgs(process.argv.slice(2));
  for (let seed = firstSeed; seed < firstSeed + games; seed++) {
    const seen: Seen[] = [];
    const played = await play(seed, seen);
    if (!played.complete) continue;
    const rows = seen.map(({ seat, f }) =>
      JSON.stringify({ seed, y: finalLead(played, seat) - f.lead, f })
    );
    if (rows.length > 0) process.stdout.write(rows.join("\n") + "\n");
  }
}

try {
  await main();
} catch (error: unknown) {
  process.stderr.write(
    `${String(error instanceof Error ? error.stack : error)}\n`
  );
  process.exit(1);
}
