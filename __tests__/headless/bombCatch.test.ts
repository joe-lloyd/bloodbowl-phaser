import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { TRAIT_RULE_SCENARIOS } from "../../src/data/ruleScenarios/traits";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GameEventNames } from "../../src/types/events";
import type { PlayerStatus } from "../../src/types/Player";
import { PlayerCondition } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import type { CommandResponse } from "../../src/headless/protocol";

const config = fixtureValue(
  TRAIT_RULE_SCENARIOS.find((e) => e.skill === SkillType.BOMBARDIER)
).configs[0];
const BOMBER = fixtureValue(
  fixtureValue(config).setup.team1Placements[0]
).playerIndex;

const DISTRACTED_LANDING_SEED = 1;
const CATCH_RE_ROLL_SEED = 1;

interface Throw {
  landed: boolean;
  dice: string[];
}

async function bombOn(
  target: {
    status?: PlayerStatus;
    conditions?: PlayerCondition[];
    skills?: SkillType[];
  },
  seed: number
): Promise<Throw> {
  const game = new HeadlessGame({
    seed,
    scenario: {
      id: "bomb-catch",
      name: "A bomb lands on a player",
      description: "",
      setup: {
        ...fixtureValue(config).setup,
        team2Placements: [{ playerIndex: 0, x: 13, y: 5, ...target }],
      },
    },
  });
  const bomberId = fixtureValue(game.ctx.teams[0].players[BOMBER]).id;
  await game.execute({
    type: "declare-action",
    playerId: bomberId,
    action: "throwBomb",
  });
  let response: CommandResponse = await game.execute({
    type: "throw-bomb",
    throwerId: bomberId,
    x: 13,
    y: 5,
  });
  const events = [...response.events];
  while (response.pendingDecision?.type === "reroll") {
    response = await game.execute({ type: "use-reroll", accept: true });
    events.push(...response.events);
  }
  const thrown = events.find((e) => e.name === GameEventNames.BombThrown);
  const to = z
    .object({ to: z.object({ x: z.number(), y: z.number() }).exactOptional() })
    .parse(thrown?.data).to;
  return {
    landed: to?.x === 13 && to.y === 5,
    dice: events
      .filter((e) => e.name === GameEventNames.DiceRoll)
      .map(
        (e) => z.object({ description: z.string() }).parse(e.data).description
      ),
  };
}

describe("a bomb that lands on a player", () => {
  it("is dropped by a Distracted player without a Catch roll", async () => {
    const thrown = await bombOn(
      { conditions: [PlayerCondition.DISTRACTED] },
      DISTRACTED_LANDING_SEED
    );
    expect(thrown).toEqual({
      landed: true,
      dice: [
        "Pass (Bomma #6): 4, needs 4+",
        "Armour Roll (Human Lineman #1): 1 + 4 = 5",
      ],
    });
  });

  it("is re-rolled with the Catch skill when the first try fails", async () => {
    const thrown = await bombOn({ skills: [SkillType.CATCH] }, CATCH_RE_ROLL_SEED);
    expect(
      thrown.dice.filter((d) => d.startsWith("Catch (Human Lineman #1)"))
    ).toEqual([
      "Catch (Human Lineman #1): 1, needs 3+",
      "Catch (Human Lineman #1): 4, needs 3+",
    ]);
  });
});
