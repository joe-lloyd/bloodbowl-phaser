import { z } from "zod";
import { skillTypeSchema } from "../../src/boundary/schemas/SkillType";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { SkillType } from "../../src/types/Skills";
import type { CommandResponse } from "../../src/headless/protocol";

function scenario(skill: SkillType, at: { x: number; y: number }): Scenario {
  return {
    id: "dodge-vacated-square-skills",
    name: "Skills of the vacated square's markers",
    description: "a Dodge-skilled lineman dodges past a skilled opponent",
    setup: {
      team1Placements: [
        { playerIndex: 0, x: 10, y: 5, skills: [SkillType.DODGE] },
      ],
      team2Placements: [
        { playerIndex: 0, x: 9, y: 5 },
        { playerIndex: 1, ...at, skills: [skill] },
      ],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: { x: 1, y: 1 },
    },
  };
}

async function dodge(skill: SkillType, at: { x: number; y: number }) {
  const game = new HeadlessGame({ scenario: scenario(skill, at), seed: 7 });
  const dodger = fixtureValue(game.snapshot().teams[0]).players[0];
  await game.execute({
    type: "declare-action",
    playerId: fixtureValue(dodger).id,
    action: "move",
  });
  return game.execute({
    type: "move",
    playerId: fixtureValue(dodger).id,
    path: [{ x: 11, y: 5 }],
  });
}

const triggered = (response: CommandResponse, skill: SkillType) =>
  response.events.some(
    (e) =>
      e.name === GameEventNames.SkillTriggered &&
      z.object({ skill: skillTypeSchema }).parse(e.data).skill === skill
  );

function dodgeModifier(response: CommandResponse): number | undefined {
  const roll = response.events.find(
    (e) =>
      e.name === GameEventNames.DiceRoll &&
      z
        .object({ rollType: z.string() })
        .parse(e.data)
        .rollType.startsWith("Dodge")
  );
  if (!roll) return undefined;
  const data = z
    .object({ value: z.number(), total: z.number() })
    .parse(roll.data);
  return data.total - data.value;
}

const destinationOnly = { x: 12, y: 5 };
const bothSquares = { x: 11, y: 4 };

describe("skills of the vacated square's markers", () => {
  it.each([
    {
      skill: SkillType.TACKLE,
      marks: "only the destination",
      at: destinationOnly,
      fires: false,
      modifier: -1,
    },
    {
      skill: SkillType.TACKLE,
      marks: "the vacated square",
      at: bothSquares,
      fires: true,
      modifier: -1,
    },
    {
      skill: SkillType.PREHENSILE_TAIL,
      marks: "only the destination",
      at: destinationOnly,
      fires: false,
      modifier: -1,
    },
    {
      skill: SkillType.PREHENSILE_TAIL,
      marks: "the vacated square",
      at: bothSquares,
      fires: true,
      modifier: -2,
    },
  ])(
    "$skill from a player marking $marks: fires $fires, dodge modifier $modifier",
    async ({ skill, at, fires, modifier }) => {
      const response = await dodge(skill, at);

      expect(triggered(response, skill)).toBe(fires);
      expect(dodgeModifier(response)).toBe(modifier);
    }
  );
});
