import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { context } from "../../src/simulation/ai/activationContext";
import { key, readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { blockFrom } from "../../src/simulation/ai/blockActivations";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { fieldPlayer } from "./fixtures";

type Setup = Pick<ScenarioSetup, "team1Placements" | "team2Placements"> &
  Partial<ScenarioSetup>;

function match(setup: Setup): HeadlessGame {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "skill-pricing",
      name: "Skills the planner prices",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        ...setup,
      },
    },
  });
}

const at = (playerIndex: number, x: number, y: number): PlayerPlacement => ({
  playerIndex,
  x,
  y,
});

const ours = (subject: HeadlessGame, index: number) =>
  fieldPlayer(subject.ctx.teams[0].players[index]);
const theirs = (subject: HeadlessGame) =>
  fieldPlayer(subject.ctx.teams[1].players[0]);

function pricing(subject: HeadlessGame) {
  const team = subject.ctx.teams[0];
  return context({
    board: readBoard(subject, team.id),
    w: DEFAULT_WEIGHTS,
    available: new Map(
      team.players
        .filter((p) => p.gridPosition)
        .map((p) => [p.id, new Set(["move", "block", "blitz"] as const)])
    ),
  });
}

const routeTo = (subject: HeadlessGame, to: { x: number; y: number }) =>
  fixtureValue(pricing(subject).routes(ours(subject, 0)).get(key(to)));

function oddsOf(subject: HeadlessGame, blitz: boolean) {
  const attacker = ours(subject, 0);
  return blockFrom({
    c: pricing(subject),
    attacker,
    target: theirs(subject),
    from: attacker.gridPosition,
    blitz,
  });
}

async function choice(subject: HeadlessGame) {
  const point = await enumerateDecision(subject, null);
  const chosen = await createPlannerCoach().choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[chosen.index]).commands[0];
  return { command, note: chosen.note };
}

const declares = (subject: HeadlessGame, index: number, action: string) => ({
  type: "declare-action",
  playerId: ours(subject, index).id,
  action,
});

async function chosenCommand(subject: HeadlessGame) {
  const { command } = await choice(subject);
  return command;
}

const skilled = (skill: SkillType, has: boolean) => (has ? [skill] : []);

const scorer = (skill: SkillType, has: boolean, rerolls = 0) =>
  match({
    teamRerolls: { team1: rerolls, team2: 0 },
    team1Placements: [{ ...at(0, 16, 5), hasBall: true }, at(1, 10, 2)],
    team2Placements: [
      { ...at(0, 17, 4), skills: skilled(skill, has) },
      at(1, 5, 9),
    ],
  });

const handOff = (skill: SkillType, has: boolean) =>
  match({
    turn: 6,
    team1Placements: [
      { ...at(0, 16, 8), hasBall: true },
      { ...at(1, 14, 8), stats: { MA: 7 } },
    ],
    team2Placements: [
      { ...at(0, 15, 8), skills: skilled(skill, has) },
      at(1, 18, 8),
      at(2, 16, 3),
    ],
  });

describe("Diving Tackle", () => {
  it("puts its -2 on a dodge away from the diver", () => {
    expect(
      routeTo(scorer(SkillType.DIVING_TACKLE, true), { x: 17, y: 6 })
    ).toMatchObject({
      chance: 1 / 3,
      rolls: [{ kind: "dodge", target: 5 }],
    });
    expect(
      routeTo(scorer(SkillType.DIVING_TACKLE, false), { x: 17, y: 6 })
    ).toMatchObject({
      chance: 2 / 3,
      rolls: [{ kind: "dodge", target: 3 }],
    });
  });

  it("blitzes the diver before the carrier dodges away from it", async () => {
    const subject = scorer(SkillType.DIVING_TACKLE, true);
    expect(await choice(subject)).toEqual({
      command: declares(subject, 1, "blitz"),
      note: "blitzes",
    });
  });

  it("runs in to score past the same player without it", async () => {
    const subject = scorer(SkillType.DIVING_TACKLE, false);
    expect(await choice(subject)).toEqual({
      command: declares(subject, 0, "move"),
      note: "runs in to score (Dodge: 3+)",
    });
  });
});

describe("Tentacles", () => {
  it("holds a mover of equal Strength on a 6 before the dodge", async () => {
    const route = routeTo(scorer(SkillType.TENTACLES, true), { x: 17, y: 6 });
    expect(route.chance).toBeCloseTo(5 / 9, 12);
    expect(route.rolls).toEqual([
      { kind: "escape", target: 2 },
      { kind: "dodge", target: 3 },
    ]);
    const { note } = await choice(scorer(SkillType.TENTACLES, true));
    expect(note).toBe("runs in to score (Tentacles escape: 2+, Dodge: 3+)");
  });

  it("spends the team re-roll on the dodge, never on the opponent's grip", () => {
    const route = routeTo(scorer(SkillType.TENTACLES, true, 1), {
      x: 17,
      y: 6,
    });
    expect(route.chance).toBeCloseTo(20 / 27, 12);
  });

  it("blocks the gripper before the carrier dodges away to hand off", async () => {
    const subject = handOff(SkillType.TENTACLES, true);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 1, "block"));
  });

  it("dodges away to hand off when nobody grips", async () => {
    const subject = handOff(SkillType.TENTACLES, false);
    expect(await chosenCommand(subject)).toEqual(
      declares(subject, 0, "handoff")
    );
  });
});

const weakHitter = (skill: SkillType, has: boolean, carrier: boolean) =>
  match({
    team1Placements: [
      { ...at(0, 10, 5), stats: { ST: 2 }, skills: skilled(skill, has) },
      at(1, 3, 2),
    ],
    team2Placements: [
      { ...at(0, 11, 5), ...(carrier && { hasBall: true as const }) },
      { ...at(1, 17, 9), ...(!carrier && { hasBall: true as const }) },
    ],
  });

const UPHILL = { knockdown: 13 / 36, attackerDown: 5 / 9 };

describe("Horns", () => {
  it("adds 1 Strength on a Blitz and nothing on a Block", () => {
    const subject = weakHitter(SkillType.HORNS, true, false);
    expect(oddsOf(subject, true)).toEqual({
      knockdown: 1 / 2,
      attackerDown: 1 / 3,
    });
    expect(oddsOf(subject, false).knockdown).toBeCloseTo(UPHILL.knockdown, 12);
    expect(oddsOf(subject, false).attackerDown).toBeCloseTo(
      UPHILL.attackerDown,
      12
    );
  });

  it("blitzes a stronger lineman on one die", async () => {
    const subject = weakHitter(SkillType.HORNS, true, false);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 0, "blitz"));
  });

  it("chases the ball rather than blitz uphill without them", async () => {
    const subject = weakHitter(SkillType.HORNS, false, false);
    expect(await choice(subject)).toEqual({
      command: declares(subject, 1, "move"),
      note: "moves to chase",
    });
  });
});

describe("Dauntless", () => {
  it("prices the roll that matches the target's Strength", () => {
    const odds = oddsOf(weakHitter(SkillType.DAUNTLESS, true, true), false);
    expect(odds.knockdown).toBeCloseTo(103 / 216, 12);
    expect(odds.attackerDown).toBeCloseTo(10 / 27, 12);
  });

  it("blitzes the stronger carrier from beside him", async () => {
    const subject = weakHitter(SkillType.DAUNTLESS, true, true);
    expect(await choice(subject)).toEqual({
      command: declares(subject, 0, "blitz"),
      note: "blitzes",
    });
  });

  it("leaves the carrier to a team-mate's rushed blitz without it", async () => {
    const subject = weakHitter(SkillType.DAUNTLESS, false, true);
    expect(await choice(subject)).toEqual({
      command: declares(subject, 1, "blitz"),
      note: "blitzes (Rush: 2+)",
    });
  });
});

const guarded = (guard: boolean, defensive: boolean) =>
  match({
    team1Placements: [
      at(0, 10, 5),
      { ...at(1, 11, 4), skills: skilled(SkillType.GUARD, guard) },
      at(2, 3, 2),
    ],
    team2Placements: [
      at(0, 11, 5),
      { ...at(1, 12, 3), skills: skilled(SkillType.DEFENSIVE, defensive) },
      { ...at(2, 17, 9), hasBall: true },
    ],
  });

const TWO_DICE = { knockdown: 23 / 36, attackerDown: 1 / 9 };

describe("Guard", () => {
  it("assists from a marked square for two dice", () => {
    const odds = oddsOf(guarded(true, false), false);
    expect(odds.knockdown).toBeCloseTo(TWO_DICE.knockdown, 12);
    expect(odds.attackerDown).toBeCloseTo(TWO_DICE.attackerDown, 12);
    expect(oddsOf(guarded(false, false), false)).toEqual({
      knockdown: 1 / 2,
      attackerDown: 1 / 3,
    });
  });

  it("blocks on the two dice its assist gives", async () => {
    const subject = guarded(true, false);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 0, "block"));
  });

  it("chases the ball when the marked team-mate cannot assist", async () => {
    const subject = guarded(false, false);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 2, "move"));
  });
});

describe("Defensive", () => {
  it("cancels the Guard of the team-mate it marks", () => {
    expect(oddsOf(guarded(true, true), false)).toEqual({
      knockdown: 1 / 2,
      attackerDown: 1 / 3,
    });
  });

  it("turns the Guard block back into a chase", async () => {
    const subject = guarded(true, true);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 2, "move"));
  });
});
