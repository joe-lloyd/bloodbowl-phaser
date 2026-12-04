import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type {
  HeadlessCommand,
  PendingDecision,
} from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";
import { PlayerStatus } from "../../src/types/Player";
import type { BlockResultType } from "../../src/services/BlockResolutionService";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { context } from "../../src/simulation/ai/activationContext";
import { key, readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { blockFrom } from "../../src/simulation/ai/blockActivations";
import { passActivations } from "../../src/simulation/ai/ballActivations";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { fieldPlayer } from "./fixtures";

type Setup = Pick<ScenarioSetup, "team1Placements" | "team2Placements"> &
  Partial<ScenarioSetup>;

function match(setup: Setup, seed = 1): HeadlessGame {
  return new HeadlessGame({
    seed,
    scenario: {
      id: "reroll-pricing",
      name: "Re-roll and dodge pricing",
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
        .map((p) => [p.id, new Set(["move", "block", "pass"] as const)])
    ),
  });
}

const routeChance = (subject: HeadlessGame, to: { x: number; y: number }) =>
  pricing(subject).routes(ours(subject, 0)).get(key(to))?.chance;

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

async function ownDeclaration(subject: HeadlessGame) {
  const id = ours(subject, 0).id;
  const coach = createPlannerCoach();
  for (let i = 0; i < 80; i++) {
    const point = await enumerateDecision(subject, null);
    const chosen = await coach.choose({
      game: subject,
      snapshot: subject.snapshot(),
      point,
      rng: createCoachRng(1),
    });
    const command = fixtureValue(point.candidates[chosen.index]).commands[0];
    if (command.type === "declare-action" && command.playerId === id)
      return { command, note: chosen.note };
    if (command.type === "end-turn") break;
    await subject.execute(command);
  }
  throw new Error(`Player ${id} never declared an action`);
}

async function chosenCommand(subject: HeadlessGame): Promise<HeadlessCommand> {
  const { command } = await choice(subject);
  return command;
}

const declares = (subject: HeadlessGame, index: number, action: string) => ({
  type: "declare-action",
  playerId: ours(subject, index).id,
  action,
});

const skilled = (skill: SkillType, has: boolean) => (has ? [skill] : []);

const lonerDodger = (loner: boolean) =>
  match({
    teamRerolls: { team1: 1, team2: 0 },
    team1Placements: [
      { ...at(0, 10, 5), skills: skilled(SkillType.LONER, loner) },
      at(1, 2, 1),
    ],
    team2Placements: [at(0, 11, 5), at(1, 17, 9)],
  });

const lonerScorer = (loner: boolean) =>
  match({
    turn: 1,
    teamRerolls: { team1: 1, team2: 0 },
    team1Placements: [
      { ...at(0, 14, 2), hasBall: true, skills: skilled(SkillType.LONER, loner) },
      { ...at(1, 12, 2), stats: { MA: 7 } },
    ],
    team2Placements: [at(0, 13, 3), at(1, 18, 1), at(2, 18, 2)],
  });

describe("Loner", () => {
  it("counts a team re-roll only when the Loner roll lets it be used", () => {
    expect(routeChance(lonerDodger(true), { x: 8, y: 5 })).toBeCloseTo(7 / 9, 12);
    expect(routeChance(lonerDodger(false), { x: 8, y: 5 })).toBeCloseTo(8 / 9, 12);
  });

  it("blocks the marker before a Loner carrier dodges to score", async () => {
    const subject = lonerScorer(true);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 1, "block"));
  });

  it("dodges in at once when the team re-roll is sure", async () => {
    const subject = lonerScorer(false);
    expect(await choice(subject)).toEqual({
      command: declares(subject, 0, "move"),
      note: "runs in to score (Dodge: 3+)",
    });
  });
});

const tailRunner = (tail: boolean) =>
  match({
    team1Placements: [
      { ...at(0, 16, 5), hasBall: true },
      { ...at(1, 10, 2), status: PlayerStatus.STUNNED },
    ],
    team2Placements: [
      { ...at(0, 17, 4), skills: skilled(SkillType.PREHENSILE_TAIL, tail) },
      at(1, 5, 9),
    ],
  });

const tailHandOff = (tail: boolean) =>
  match({
    turn: 6,
    team1Placements: [
      { ...at(0, 16, 8), hasBall: true },
      { ...at(1, 14, 8), stats: { MA: 7 } },
    ],
    team2Placements: [
      { ...at(0, 15, 8), skills: skilled(SkillType.PREHENSILE_TAIL, tail) },
      at(1, 18, 8),
      at(2, 16, 3),
    ],
  });

describe("Prehensile Tail", () => {
  it("needs one more on a dodge away from a tail", async () => {
    expect(routeChance(tailRunner(true), { x: 17, y: 6 })).toBeCloseTo(1 / 2, 12);
    expect(routeChance(tailRunner(false), { x: 17, y: 6 })).toBeCloseTo(2 / 3, 12);
    const { note } = await choice(tailRunner(true));
    expect(note).toBe("runs in to score (Dodge: 4+)");
  });

  it("blocks the tail before the carrier dodges away from it", async () => {
    const subject = tailHandOff(true);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 1, "block"));
  });

  it("blocks the marker before the carrier moves even with no tail", async () => {
    const subject = tailHandOff(false);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 1, "block"));
    const { command } = await ownDeclaration(subject);
    expect(command).toEqual(declares(subject, 0, "move"));
  });
});

const breaker = (skill: boolean) =>
  match({
    team1Placements: [
      {
        ...at(0, 10, 5),
        stats: { ST: 5, AG: 5, MA: 5 },
        skills: skilled(SkillType.BREAK_TACKLE, skill),
      },
      at(1, 3, 2),
    ],
    team2Placements: [at(0, 11, 5), { ...at(1, 9, 8), hasBall: true }, at(2, 16, 9)],
  });

describe("Break Tackle", () => {
  it("adds the engine's bonus to the first dodge", () => {
    expect(routeChance(breaker(true), { x: 8, y: 5 })).toBeCloseTo(5 / 6, 12);
    expect(routeChance(breaker(false), { x: 8, y: 5 })).toBeCloseTo(1 / 3, 12);
  });

  it("dodges free to blitz their carrier", async () => {
    const subject = breaker(true);
    expect(await ownDeclaration(subject)).toEqual({
      command: declares(subject, 0, "blitz"),
      note: "blitzes (Dodge: 2+)",
    });
  });

  it("blocks his marker and leaves the blitz to a team-mate without it", async () => {
    const subject = breaker(false);
    const { command } = await ownDeclaration(subject);
    expect(command).toEqual(declares(subject, 0, "block"));
  });
});

const brawler = (skill: boolean) =>
  match({
    team1Placements: [
      { ...at(0, 10, 5), skills: skilled(SkillType.BRAWLER, skill) },
      at(1, 3, 2),
    ],
    team2Placements: [at(0, 11, 5), { ...at(1, 17, 9), hasBall: true }],
  });

function brawlerOdds(skill: boolean) {
  const subject = brawler(skill);
  const attacker = ours(subject, 0);
  return blockFrom({
    c: pricing(subject),
    attacker,
    target: theirs(subject),
    from: attacker.gridPosition,
  });
}

const facesOf = (pending: PendingDecision | null) =>
  pending?.type === "block-dice" && pending.brawlerAvailable === true
    ? pending.options.map((o) => o.type).join(",")
    : "";

async function strongBlockRolled(faces: readonly BlockResultType[]) {
  for (let seed = 1; seed <= 600; seed++) {
    const subject = match(
      {
        team1Placements: [
          { ...at(0, 10, 5), stats: { ST: 4 }, skills: [SkillType.BRAWLER] },
          at(1, 3, 2),
        ],
        team2Placements: [at(0, 11, 5), { ...at(1, 17, 9), hasBall: true }],
      },
      seed
    );
    const attackerId = ours(subject, 0).id;
    await subject.execute({ type: "declare-action", playerId: attackerId, action: "block" });
    const { pendingDecision } = await subject.execute({
      type: "block",
      attackerId,
      defenderId: theirs(subject).id,
    });
    if (facesOf(pendingDecision) === faces.join(",")) return subject;
  }
  throw new Error(`No seed rolled ${faces.join(", ")}`);
}

describe("Brawler", () => {
  it("prices the Both Down re-roll on a one-die Block", () => {
    expect(brawlerOdds(true).knockdown).toBeCloseTo(5 / 12, 12);
    expect(brawlerOdds(true).attackerDown).toBeCloseTo(2 / 9, 12);
    expect(brawlerOdds(false)).toEqual({ knockdown: 1 / 2, attackerDown: 1 / 3 });
  });

  it("declares a Block, where the re-roll applies, rather than a Blitz", async () => {
    const subject = brawler(true);
    const { command } = await ownDeclaration(subject);
    expect(command).toEqual(declares(subject, 0, "block"));
  });

  it("blitzes the same marker without it", async () => {
    const subject = brawler(false);
    const { command } = await ownDeclaration(subject);
    expect(command).toEqual(declares(subject, 0, "blitz"));
  });

  it("re-rolls a Both Down beside a Push for a chance of a Pow", async () => {
    const subject = await strongBlockRolled(["push", "both-down"]);
    expect(await chosenCommand(subject)).toEqual({
      type: "brawler-reroll-block",
      attackerId: ours(subject, 0).id,
    });
  });

  it("keeps a Pow beside a Both Down", async () => {
    const subject = await strongBlockRolled(["pow", "both-down"]);
    expect(await chosenCommand(subject)).toEqual({
      type: "choose-block-result",
      index: 0,
    });
  });
});

const thrower = (skill: boolean) =>
  match({
    turn: 4,
    team1Placements: [
      {
        ...at(0, 13, 1),
        hasBall: true,
        stats: { PA: 2, MA: 5 },
        skills: skilled(SkillType.SAFE_PASS, skill),
      },
      { ...at(1, 19, 0), stats: { AG: 2 } },
    ],
    team2Placements: [at(0, 12, 2), at(1, 15, 1)],
  });

function passValue(skill: boolean) {
  const subject = thrower(skill);
  const [pass] = passActivations(pricing(subject), ours(subject, 0));
  return fixtureValue(pass).value;
}

async function receiverSettled(skill: boolean) {
  const subject = thrower(skill);
  const receiver = ours(subject, 1).id;
  await subject.execute({ type: "declare-action", playerId: receiver, action: "move" });
  await subject.execute({ type: "end-activation", playerId: receiver });
  return subject;
}

describe("Safe Pass", () => {
  it("spares a natural 1 the Turnover and the loose ball", () => {
    const failure =
      DEFAULT_WEIGHTS.turnoverBase + DEFAULT_WEIGHTS.ownDown + DEFAULT_WEIGHTS.ballLoss;
    expect(passValue(true) - passValue(false)).toBeCloseTo(failure / 6, 9);
    expect(failure / 6).toBe(14);
  });

  it("throws to the end zone with Safe Pass", async () => {
    const subject = await receiverSettled(true);
    expect(await chosenCommand(subject)).toEqual(declares(subject, 0, "pass"));
  });

  it("ends the turn rather than throw the same pass without it", async () => {
    const subject = await receiverSettled(false);
    expect(await chosenCommand(subject)).toEqual({ type: "end-turn" });
  });
});
