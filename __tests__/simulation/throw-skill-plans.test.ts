import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { enumerateDecision } from "../../src/simulation/candidates";
import {
  availableActions,
  createPlannerCoach,
} from "../../src/simulation/ai/planner";
import { activations } from "../../src/simulation/ai/activations";
import { readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { createSearchCoach } from "../../src/simulation/ai/search";
import { createCoachRng } from "../../src/simulation/rng";
import type { Coach } from "../../src/simulation/coach";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";

function game(setup: Partial<ScenarioSetup>) {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "throw-skill-plans",
      name: "Throw skill plans",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 6,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements: [],
        team2Placements: [{ playerIndex: 0, x: 1, y: 1 }],
        ...setup,
      },
    },
  });
}

const troll = (
  skills: SkillType[],
  at: Partial<PlayerPlacement> = {}
): PlayerPlacement => ({
  playerIndex: 0,
  x: 9,
  y: 5,
  skills: [SkillType.THROW_TEAM_MATE, ...skills],
  stats: { MA: 4, ST: 5, AG: 5, PA: 5, AV: 10 },
  ...at,
});

const freeGoblin = (
  skills: SkillType[],
  at: Partial<PlayerPlacement> = {}
): PlayerPlacement => ({
  playerIndex: 1,
  x: 10,
  y: 5,
  skills: [SkillType.RIGHT_STUFF, SkillType.DODGE, SkillType.STUNTY, ...skills],
  stats: { MA: 2, ST: 2, AG: 3, PA: 6, AV: 8 },
  ...at,
});

const goblin = (
  skills: SkillType[],
  at: Partial<PlayerPlacement> = {}
): PlayerPlacement => ({ ...freeGoblin(skills, at), hasBall: true });

async function choose(subject: HeadlessGame, coach: Coach) {
  const point = await enumerateDecision(subject, null);
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  return fixtureValue(point.candidates[choice.index]).commands[0];
}

async function throwValue(team1Placements: PlayerPlacement[]) {
  const subject = game({ team1Placements });
  const point = await enumerateDecision(subject, null);
  const plans = activations({
    board: readBoard(subject, "team1"),
    w: DEFAULT_WEIGHTS,
    available: availableActions(point.candidates),
  }).filter((a) => a.action === "throwTeamMate");
  return Math.max(-Infinity, ...plans.map((a) => a.value));
}

const thrownBy = async (skills: SkillType[]) =>
  throwValue([troll(skills), goblin([])]);

const declared = (command: HeadlessCommand) =>
  command.type === "declare-action" ? command.action : command.type;

describe("Thrower skills in the throw's worth", () => {
  it("prices a throw higher with Strong Arm and Bullseye, and lower with Always Hungry", async () => {
    const plain = await thrownBy([]);
    expect(plain).toBeGreaterThan(0);
    expect(await thrownBy([SkillType.STRONG_ARM])).toBeGreaterThan(plain);
    expect(await thrownBy([SkillType.BULLSEYE])).toBeGreaterThan(plain);
    expect(await thrownBy([SkillType.ALWAYS_HUNGRY])).toBeLessThan(plain);
  });
});

const farBackPlacements = (skills: SkillType[]) => [
  troll([], { x: 9, stats: { MA: 1, ST: 5, AG: 5, PA: 4, AV: 10 } }),
  goblin(skills, { x: 10, stats: { MA: 1, ST: 2, AG: 3, PA: 6, AV: 8 } }),
];

const farBack = (skills: SkillType[]) =>
  game({ team1Placements: farBackPlacements(skills) });

describe("The Doom Diver's reach", () => {
  it("prices a Swoop carrier's throw above a plain Goblin's, and throws him", async () => {
    expect(await throwValue(farBackPlacements([SkillType.SWOOP]))).toBeGreaterThan(
      await throwValue(farBackPlacements([]))
    );
    const coach = createPlannerCoach();
    expect(await choose(farBack([SkillType.SWOOP]), coach)).toMatchObject({
      action: "throwTeamMate",
    });
  });

  it("throws the Doom Diver at Hard too", async () => {
    const coach = createSearchCoach({ budget: { samples: 4, options: 3 } });
    expect(declared(await choose(farBack([SkillType.SWOOP]), coach))).toBe(
      "throwTeamMate"
    );
  });
});

async function cagedCarrier(goblinSkills: SkillType[]) {
  const subject = game({
    turn: 3,
    teamRerolls: { team1: 1, team2: 1 },
    team1Placements: [
      troll([SkillType.BULLSEYE], {
        x: 10,
        stats: { MA: 4, ST: 5, AG: 5, PA: 4, AV: 10 },
      }),
      freeGoblin(goblinSkills, { x: 9, stats: { MA: 6, ST: 2, AG: 3, PA: 6, AV: 8 } }),
      {
        playerIndex: 2,
        x: 13,
        y: 3,
        skills: [SkillType.SURE_HANDS, SkillType.DODGE],
        stats: { MA: 7, ST: 3, AG: 2, PA: 3, AV: 9 },
      },
    ],
    team2Placements: [
      { playerIndex: 0, x: 13, y: 4, hasBall: true, stats: { MA: 6, ST: 4, AG: 3, PA: 4, AV: 8 } },
      { playerIndex: 1, x: 12, y: 3 },
      { playerIndex: 2, x: 14, y: 3 },
      { playerIndex: 3, x: 12, y: 5 },
      { playerIndex: 4, x: 14, y: 5 },
    ],
  });
  const handler = fixtureValue(subject.ctx.teams[0].players[2]).id;
  await subject.execute({ type: "declare-action", playerId: handler, action: "blitz" });
  await subject.execute({ type: "end-activation", playerId: handler });
  return subject;
}

async function crashValue(goblinSkills: SkillType[]) {
  const subject = await cagedCarrier(goblinSkills);
  const point = await enumerateDecision(subject, null);
  const plans = activations({
    board: readBoard(subject, "team1"),
    w: DEFAULT_WEIGHTS,
    available: availableActions(point.candidates),
  }).filter((a) => a.action === "throwTeamMate");
  return Math.max(-Infinity, ...plans.map((a) => a.value));
}

describe("A crash on the caged carrier, with the Blitz spent", () => {
  it("throws the Goblin at the carrier, and Lethal Flight makes it worth more", async () => {
    const coach = createPlannerCoach();
    expect(declared(await choose(await cagedCarrier([SkillType.LETHAL_FLIGHT]), coach))).toBe(
      "throwTeamMate"
    );
    expect(await crashValue([SkillType.LETHAL_FLIGHT])).toBeGreaterThan(
      await crashValue([])
    );
  });

  it("aims the crash at the carrier's square", async () => {
    const subject = await cagedCarrier([SkillType.LETHAL_FLIGHT]);
    const coach = createPlannerCoach();
    await subject.execute(await choose(subject, coach));
    let command = await choose(subject, coach);
    for (let i = 0; i < 6 && command.type === "move"; i++) {
      await subject.execute(command);
      command = await choose(subject, coach);
    }
    expect(command).toMatchObject({ type: "throw-teammate", x: 13, y: 4 });
  });

  it("throws the Lethal Flight Goblin at the carrier at Hard", async () => {
    const coach = createSearchCoach({ budget: { samples: 4, options: 3 } });
    expect(declared(await choose(await cagedCarrier([SkillType.LETHAL_FLIGHT]), coach))).toBe(
      "throwTeamMate"
    );
  });
});

describe("Moving before the throw", () => {
  it("walks the Troll forward, then throws the carrier from the new square", async () => {
    const subject = game({ team1Placements: [troll([]), goblin([])] });
    const coach = createPlannerCoach();
    const played: HeadlessCommand[] = [];
    while (played.at(-1)?.type !== "throw-teammate" && played.length < 8) {
      const command = await choose(subject, coach);
      played.push(command);
      await subject.execute(command);
    }
    const trollId = fixtureValue(subject.ctx.teams[0].players[0]).id;

    expect(played[0]).toMatchObject({ playerId: trollId, action: "throwTeamMate" });
    expect(played.slice(1, -1).length).toBeGreaterThan(0);
    expect(played.slice(1, -1).every((c) => c.type === "move")).toBe(true);
    expect(played.at(-1)).toMatchObject({ type: "throw-teammate", throwerId: trollId });
  });
});
