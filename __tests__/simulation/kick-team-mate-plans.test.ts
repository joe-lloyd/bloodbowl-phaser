import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement } from "../../src/types/Scenario";

const OGRE = { MA: 5, ST: 5, AG: 4, AV: 10 };

const punter = (extra: Partial<PlayerPlacement> = {}): PlayerPlacement => ({
  playerIndex: 0,
  x: 10,
  y: 6,
  skills: [SkillType.KICK_TEAM_MATE],
  stats: { ...OGRE, PA: 4 },
  ...extra,
});

const surePunter = punter({ stats: { ...OGRE, PA: 2 } });

const blocker = (skills: SkillType[] = []): PlayerPlacement => ({
  playerIndex: 1,
  x: 10,
  y: 4,
  skills: [SkillType.THROW_TEAM_MATE, ...skills],
  stats: { ...OGRE, PA: 5 },
});

const gnoblar: PlayerPlacement = {
  playerIndex: 2,
  x: 11,
  y: 5,
  hasBall: true,
  skills: [SkillType.RIGHT_STUFF, SkillType.DODGE],
  stats: { MA: 2, ST: 1, AG: 3, PA: 4, AV: 6 },
};

function lastTurn(team1Placements: PlayerPlacement[]) {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "kick-team-mate-plans",
      name: "Kick Team-mate plans",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 6,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements,
        team2Placements: [{ playerIndex: 0, x: 1, y: 1 }],
      },
    },
  });
}

async function step(subject: HeadlessGame): Promise<HeadlessCommand> {
  const point = await enumerateDecision(subject, null);
  const choice = await createPlannerCoach().choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const result = await subject.execute(command);
  expect(result.ok, JSON.stringify(command)).toBe(true);
  return command;
}

async function launch(subject: HeadlessGame) {
  const declared = await step(subject);
  let command = await step(subject);
  for (let i = 0; i < 6 && command.type === "move"; i++)
    command = await step(subject);
  return { declared, launched: command };
}

const idOf = (subject: HeadlessGame, index: number) =>
  fixtureValue(subject.ctx.teams[0].players[index]).id;

describe("Kick Team-mate plans", () => {
  it("kicks the carrier with the Runt Punter, the surer launcher", async () => {
    const subject = lastTurn([surePunter, blocker(), gnoblar]);

    const { declared, launched } = await launch(subject);
    expect(declared).toEqual({
      type: "declare-action",
      playerId: idOf(subject, 0),
      action: "throwTeamMate",
    });
    expect(launched).toMatchObject({
      type: "throw-teammate",
      throwerId: idOf(subject, 0),
      teammateId: idOf(subject, 2),
      mode: "kick",
    });
  });

  it("plays the kick through to a touchdown", async () => {
    const subject = lastTurn([surePunter, blocker(), gnoblar]);
    const played: HeadlessCommand[] = [];
    while (played.length < 12 && subject.snapshot().score["team1"] === 0)
      played.push(await step(subject));

    const kick = played.findIndex((c) => c.type === "throw-teammate");
    expect(played[0]).toMatchObject({ type: "declare-action", playerId: idOf(subject, 0) });
    expect(played[kick]).toMatchObject({
      type: "throw-teammate",
      mode: "kick",
      teammateId: idOf(subject, 2),
    });
    expect(subject.snapshot().score).toEqual({ team1: 1, team2: 0 });
  });

  it("throws instead when Strong Arm makes the Blocker as sure, since a fumbled throw can still land", async () => {
    const subject = lastTurn([
      punter(),
      blocker([SkillType.STRONG_ARM]),
      gnoblar,
    ]);

    const { declared, launched } = await launch(subject);
    expect(declared).toEqual({
      type: "declare-action",
      playerId: idOf(subject, 1),
      action: "throwTeamMate",
    });
    expect(launched).toMatchObject({
      type: "throw-teammate",
      throwerId: idOf(subject, 1),
      mode: "throw",
    });
  });

  it("counts Strong Arm on a kick, so a PA 5 kicker with it out-kicks a PA 5 thrower", async () => {
    const subject = lastTurn([
      punter({
        skills: [SkillType.KICK_TEAM_MATE, SkillType.STRONG_ARM],
        stats: { ...OGRE, PA: 5 },
      }),
      blocker(),
      gnoblar,
    ]);

    const { declared, launched } = await launch(subject);
    expect(declared).toEqual({
      type: "declare-action",
      playerId: idOf(subject, 0),
      action: "throwTeamMate",
    });
    expect(launched).toMatchObject({
      type: "throw-teammate",
      throwerId: idOf(subject, 0),
      mode: "kick",
    });
  });

  it("offers a player with both traits a kick and a throw, and takes the throw", async () => {
    const both = punter({
      skills: [SkillType.KICK_TEAM_MATE, SkillType.THROW_TEAM_MATE],
    });
    const subject = lastTurn([both, gnoblar]);
    await subject.execute({
      type: "declare-action",
      playerId: idOf(subject, 0),
      action: "throwTeamMate",
    });

    const point = await enumerateDecision(subject, null);
    const modes = new Set(
      point.candidates.flatMap((c) =>
        c.commands[0].type === "throw-teammate" ? [c.commands[0].mode] : []
      )
    );
    expect(modes).toEqual(new Set(["throw", "kick"]));
    let command = await step(subject);
    for (let i = 0; i < 6 && command.type === "move"; i++)
      command = await step(subject);
    expect(command).toMatchObject({
      type: "throw-teammate",
      mode: "throw",
    });
  });
});
