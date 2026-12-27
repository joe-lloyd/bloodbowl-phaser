import { expect, it } from "vitest";
import { type PlayoutRound, createSearchCoach } from "../../src/simulation/ai/search";
import type { Coach, CoachContext } from "../../src/simulation/coach";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { GamePhase } from "../../src/types/GameState";

async function firstRound(budget: Parameters<typeof createSearchCoach>[0]["budget"]): Promise<PlayoutRound> {
  const rounds: PlayoutRound[] = [];
  const search = createSearchCoach({
    budget,
    playouts: (round) => {
      rounds.push(round);
      return Promise.resolve(round.seeds.map(() => round.indices.map(() => 0)));
    },
  });
  const planner = createPlannerCoach();
  const coach: Coach = {
    name: "first-round",
    choose: (context: CoachContext) => {
      const { phase, pending } = context.point;
      const searches = rounds.length === 0 && phase === GamePhase.PLAY && !pending;
      return (searches ? search : planner).choose(context);
    },
  };
  await runFourSeatMatch({ seed: 11, rosters: rostersFor(11), coaches: [coach, coach, coach, coach], maxCommands: 200 });
  const [first] = rounds;
  if (!first) throw new Error("no search within 200 commands");
  return first;
}

it("searches Deathbowl with the plays and samples set for it", async () => {
  const round = await firstRound({ samples: 2, options: 6, deathbowl: { samples: 1, options: 3 } });
  expect(round.indices).toHaveLength(3);
  expect(round.seeds).toHaveLength(1);
}, 30_000);
