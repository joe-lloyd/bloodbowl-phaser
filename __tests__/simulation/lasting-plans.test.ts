import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { game } from "./fixtures";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { STANDARD_VARIETY } from "../../src/simulation/ai/gamePlans";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { PlayerPlacement } from "../../src/types/Scenario";

const RUNNER = { MA: 8, AG: 3, PA: 5, ST: 3, AV: 8 };
const LINEMAN = { MA: 4, AG: 4, PA: 4, ST: 3, AV: 8 };
const THROWER = { ...LINEMAN, PA: 3 };

function lineman(playerIndex: number, stats = LINEMAN): PlayerPlacement {
  return {
    playerIndex,
    x: 6,
    y: playerIndex,
    stats,
    skills: [SkillType.CATCH],
  };
}

const runner = (playerIndex: number): PlayerPlacement => ({
  playerIndex,
  x: 8,
  y: playerIndex,
  stats: RUNNER,
  skills: [SkillType.DODGE, SkillType.SURE_HANDS],
});

function opponent(playerIndex: number): PlayerPlacement {
  return { playerIndex, x: 14, y: playerIndex + 2, stats: LINEMAN };
}

function match(team1Placements: PlayerPlacement[]) {
  const subject = game({
    turn: 1,
    team1Placements,
    team2Placements: [0, 1, 2, 3, 4, 5, 6].map((i) => opponent(i)),
  });
  for (const team of subject.ctx.teams)
    for (const player of team.players.slice(7))
      player.status = PlayerStatus.INJURED;
  return subject;
}

const runningTeam = () =>
  match([
    runner(0),
    runner(1),
    lineman(2, THROWER),
    lineman(3),
    lineman(4),
    lineman(5),
    lineman(6),
  ]);

const passingTeam = () =>
  match([
    runner(0),
    lineman(1, { ...LINEMAN, PA: 2 }),
    lineman(2, { ...LINEMAN, AG: 2, MA: 6 }),
    lineman(3),
    lineman(4),
    lineman(5),
    lineman(6),
  ]);

const planned = () =>
  createPlannerCoach({ weights: { ...DEFAULT_WEIGHTS, planLean: 1 } });

async function planAfterChoosing(
  coach: ReturnType<typeof planned>,
  subject: HeadlessGame,
  seed = 1
) {
  const point = await enumerateDecision(subject, null);
  await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(seed),
  });
  return coach.planOf(subject, "team1");
}

function injure(subject: HeadlessGame, ...indices: number[]) {
  const players = fixtureValue(subject.ctx.teams[0]).players;
  for (const index of indices) {
    const player = fixtureValue(players[index]);
    player.status = PlayerStatus.INJURED;
    delete player.gridPosition;
  }
}

describe("a game plan that lasts and adapts", () => {
  it("runs with fast ball handlers and throws once both are injured", async () => {
    const coach = planned();
    const subject = runningTeam();
    expect(await planAfterChoosing(coach, subject)).toBe("grind");
    injure(subject, 0, 1);
    expect(await planAfterChoosing(coach, subject)).toBe("aerial");
  });

  it("keeps running when one fast handler is still on the pitch", async () => {
    const coach = planned();
    const subject = runningTeam();
    expect(await planAfterChoosing(coach, subject)).toBe("grind");
    injure(subject, 0);
    expect(await planAfterChoosing(coach, subject)).toBe("grind");
  });

  it("keeps its plan when a touchdown leaves another plan only just ahead", async () => {
    const coach = planned();
    const subject = passingTeam();
    expect(await planAfterChoosing(coach, subject)).toBe("aerial");
    subject.ctx.gameService.getState().score["team1"] = 1;
    expect(await planAfterChoosing(coach, subject)).toBe("aerial");
    expect(await planAfterChoosing(planned(), subject)).toBe("grind");
  });

  it("lets Standard draw any plan within its margin, the best most often", async () => {
    const seen: Record<string, number> = {};
    for (let seed = 1; seed <= 40; seed++) {
      const coach = createPlannerCoach({ variety: STANDARD_VARIETY });
      const plan = String(await planAfterChoosing(coach, runningTeam(), seed));
      seen[plan] = (seen[plan] ?? 0) + 1;
    }
    expect(seen).toEqual({
      grind: 21,
      flank: 7,
      balanced: 7,
      bash: 3,
      aerial: 2,
    });
  });

  it("draws no game plan for the planner at its default weights", async () => {
    const coach = createPlannerCoach();
    expect(await planAfterChoosing(coach, runningTeam())).toBeUndefined();
  });
});
