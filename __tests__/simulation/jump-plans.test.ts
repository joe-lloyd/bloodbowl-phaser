import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";

interface Board {
  roster: RosterName;
  ours: PlayerPlacement[];
  theirs: PlayerPlacement[];
  seed?: number;
}

function game({ roster, ours, theirs, seed = 1 }: Board): HeadlessGame {
  return new HeadlessGame({
    seed,
    scenario: {
      id: "jump-plans",
      name: "Jump choices",
      description: "",
      setup: {
        team1Roster: roster,
        team1Placements: ours,
        team2Placements: theirs,
        activeTeam: "team1",
        turn: 3,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
}

async function choose(subject: HeadlessGame): Promise<HeadlessCommand> {
  const coach = createPlannerCoach();
  const point = await enumerateDecision(subject, null);
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const response = await subject.execute(command);
  expect(response.ok, JSON.stringify(command)).toBe(true);
  return command;
}

const ourId = (subject: HeadlessGame, index: number) =>
  fixtureValue(subject.ctx.teams[0].players[index]).id;

const SQUIG_HOPPER = 0;
const SQUIG_HERDER = 2;

const inFront: PlayerPlacement[] = [
  { playerIndex: 0, x: 18, y: 4 },
  { playerIndex: 1, x: 18, y: 6 },
];

const pocket: PlayerPlacement[] = [
  ...inFront,
  { playerIndex: 2, x: 16, y: 4 },
  { playerIndex: 3, x: 16, y: 6 },
];

function hopperAmong(theirs: PlayerPlacement[], seed = 1): HeadlessGame {
  return game({
    roster: RosterName.NIGHT_GOBLIN,
    ours: [
      { playerIndex: SQUIG_HOPPER, x: 17, y: 5, hasBall: true },
      { playerIndex: SQUIG_HERDER, x: 15, y: 8, status: PlayerStatus.STUNNED },
    ],
    theirs,
    seed,
  });
}

async function leaperBehind(
  standing: PlayerPlacement[],
  skills: SkillType[] = [SkillType.LEAP]
): Promise<HeadlessGame> {
  const subject = game({
    roster: RosterName.WOOD_ELF,
    ours: [{ playerIndex: 0, x: 12, y: 5, hasBall: true, skills }],
    theirs: [
      { playerIndex: 0, x: 18, y: 5, status: PlayerStatus.PRONE },
      ...standing,
    ],
  });
  const playerId = ourId(subject, 0);
  await subject.execute({ type: "declare-action", playerId, action: "move" });
  for (const x of [13, 14, 15, 16, 17])
    await subject.execute({ type: "move", playerId, path: [{ x, y: 5 }] });
  return subject;
}

const markers: PlayerPlacement[] = [
  { playerIndex: 1, x: 18, y: 4 },
  { playerIndex: 2, x: 18, y: 6 },
];

describe("Jump plans", () => {
  it("hops a Pogo carrier out of a pocket where every dodge lands in two tackle zones", async () => {
    const subject = hopperAmong(pocket);
    const id = ourId(subject, SQUIG_HOPPER);
    expect(await choose(subject)).toEqual({
      type: "declare-action",
      playerId: id,
      action: "move",
    });
    expect(await choose(subject)).toMatchObject({
      type: "jump",
      playerId: id,
      x: 19,
    });
  });

  it("dodges a Pogo carrier with Dodge out of two markers when one dodge frees the walk", async () => {
    const subject = hopperAmong(inFront);
    const id = ourId(subject, SQUIG_HOPPER);
    await choose(subject);
    expect(await choose(subject)).toMatchObject({
      type: "move",
      playerId: id,
      path: [{ x: 16 }],
    });
  });

  it("leaps a carrier over a prone player into the end zone", async () => {
    const subject = await leaperBehind(markers);
    const id = ourId(subject, 0);
    expect(await choose(subject)).toMatchObject({
      type: "jump",
      playerId: id,
      x: 19,
    });
  });

  it("jumps a carrier without Leap over a prone player when no walk reaches", async () => {
    const subject = await leaperBehind(markers, []);
    expect(await choose(subject)).toMatchObject({ type: "jump", x: 19 });
  });

  it("dodges a Wardancer out of two markers when Dodge makes the walk safer than the leap", async () => {
    const subject = game({
      roster: RosterName.WOOD_ELF,
      ours: [
        {
          playerIndex: 0,
          x: 17,
          y: 5,
          hasBall: true,
          skills: [SkillType.BLOCK, SkillType.DODGE, SkillType.LEAP],
        },
      ],
      theirs: markers.map((marker) => ({ ...marker, x: 17 })),
    });
    const id = ourId(subject, 0);
    expect(await choose(subject)).toEqual({
      type: "declare-action",
      playerId: id,
      action: "move",
    });
    expect(await choose(subject)).toMatchObject({
      type: "move",
      playerId: id,
      path: [{ x: 18 }],
    });
  });

  it("walks round a prone player when the walk is free", async () => {
    const subject = await leaperBehind([]);
    expect(await choose(subject)).toMatchObject({ type: "move" });
  });

  it("dodges back and walks round when a full move makes that safer than the jump", async () => {
    const subject = game({
      roster: RosterName.WOOD_ELF,
      ours: [{ playerIndex: 0, x: 17, y: 5, hasBall: true, skills: [SkillType.LEAP] }],
      theirs: [
        { playerIndex: 0, x: 18, y: 5, status: PlayerStatus.PRONE },
        ...markers,
      ],
    });
    await choose(subject);
    expect(await choose(subject)).toMatchObject({ type: "move", path: [{ x: 16 }] });
  });

  it("plays a whole jump through the engine and reaches the next decision", async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const subject = hopperAmong(pocket, seed);
      const id = ourId(subject, SQUIG_HOPPER);
      const commands: HeadlessCommand[] = [];
      while (
        commands.length < 30 &&
        subject.ctx.gameService.getState().turn.teamId ===
          subject.ctx.teams[0].id
      ) {
        const command = await choose(subject);
        commands.push(command);
        if (command.type === "jump") break;
      }
      expect(commands).toContainEqual(
        expect.objectContaining({ type: "jump", playerId: id })
      );
      const point = await enumerateDecision(subject, null);
      expect(point.candidates.length).toBeGreaterThan(0);
    }
  });
});
