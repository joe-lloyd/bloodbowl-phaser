import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type CommandResponse } from "../../src/headless/protocol";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { diceDescriptions, throwTeamMate } from "../utils/declared-actions";

function scenario(opts: {
  throwerSkills?: SkillType[];
  markers?: { x: number; y: number }[];
  mateHasBall?: boolean;
}): Scenario {
  return {
    id: "ttm-landing",
    name: "Throw Team-mate landing",
    description: "an ogre-style thrower launches a team-mate four squares",
    setup: {
      team1Placements: [
        {
          playerIndex: 0,
          x: 4,
          y: 5,
          skills: [SkillType.THROW_TEAM_MATE, ...(opts.throwerSkills ?? [])],
        },
        { playerIndex: 1, x: 5, y: 5, skills: [SkillType.RIGHT_STUFF] },

        { playerIndex: 2, x: 1, y: 1 },
      ],
      team2Placements: [
        { playerIndex: 0, x: 16, y: 9 },
        ...(opts.markers ?? []).map((m, i) => ({ playerIndex: i + 1, ...m })),
      ],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: opts.mateHasBall ? { x: 5, y: 5 } : { x: 15, y: 2 },
    },
  };
}

const SUPERB_FIVE_SEED = 2;

const NATURAL_SIX_SEED = 4;

const SUBPAR_SEED = 1;

const LANDING_FAILS_SEED = 5;

async function settleThrow(
  game: HeadlessGame,
  first: CommandResponse,
  bullseyeAnswers: readonly boolean[]
) {
  const events = [...first.events];
  const prompts: string[] = [];
  const answers = [...bullseyeAnswers];
  let response = first;
  for (;;) {
    const pending = response.pendingDecision;
    if (pending?.type === "reaction") {
      prompts.push(pending.prompt);
      response = await game.execute({
        type: "use-reaction",
        accept: answers.shift() ?? false,
      });
    } else if (pending?.type === "reroll") {
      response = await game.execute({ type: "use-reroll", accept: false });
    } else {
      return { response, events, prompts };
    }
    events.push(...response.events);
  }
}

async function throwMate(
  seed: number,
  opts: Parameters<typeof scenario>[0],
  bullseyeAnswers: readonly boolean[] = []
) {
  const game = new HeadlessGame({ scenario: scenario(opts), seed });
  const { response, events, prompts } = await settleThrow(
    game,
    await throwTeamMate(game, { x: 8, y: 5 }),
    bullseyeAnswers
  );
  const dice = diceDescriptions(events);
  const mate = fixtureValue(response.snapshot.teams[0]).players[1];
  return { response, dice, mate, prompts };
}

describe("Throw Team-mate landing", () => {
  it("Bullseye scatters any Superb Throw twice and offers each Scatter for a re-roll", async () => {
    const { dice, mate, prompts } = await throwMate(
      SUPERB_FIVE_SEED,
      { throwerSkills: [SkillType.BULLSEYE] },
      [false, false]
    );

    expect(dice).toEqual([
      "Throw Team-mate (Human Lineman #1): 5, needs 5+",
      "Team-mate Scatter: 3, 3",
      "Landing (Human Lineman #2): 4, needs 3+",
    ]);
    expect(prompts).toEqual([
      "Human Lineman #2 lands 2 squares from the target. Re-roll scatter 1 of 2?",
      "Human Lineman #2 lands 2 squares from the target. Re-roll scatter 2 of 2?",
    ]);
    expect(fixtureValue(mate).position).toEqual({ x: 10, y: 3 });
  });

  it("Bullseye re-rolls only the Scatter the coach picks", async () => {
    const { dice, mate } = await throwMate(
      SUPERB_FIVE_SEED,
      { throwerSkills: [SkillType.BULLSEYE] },
      [false, true]
    );

    expect(dice).toEqual([
      "Throw Team-mate (Human Lineman #1): 5, needs 5+",
      "Team-mate Scatter: 3, 3",
      "Bullseye Scatter Re-roll: 5",
      "Landing (Human Lineman #2): 6, needs 3+",
    ]);
    expect(fixtureValue(mate).position).toEqual({ x: 10, y: 4 });
  });

  it("takes -1 for each opponent Marking the landing square", async () => {
    const { dice, mate } = await throwMate(
      NATURAL_SIX_SEED,
      {
        throwerSkills: [SkillType.BULLSEYE],
        markers: [
          { x: 9, y: 2 },
          { x: 9, y: 4 },
        ],
      },
      [false, false]
    );

    expect(fixtureValue(mate).position).toEqual({ x: 9, y: 3 });
    expect(dice[2]).toBe("Landing (Human Lineman #2): 1, needs 5+");
  });

  it("takes -1 after a Subpar Throw", async () => {
    const { dice } = await throwMate(SUBPAR_SEED, {});

    expect(dice.slice(0, 3)).toEqual([
      "Throw Team-mate (Human Lineman #1): 4, needs 5+",
      "Team-mate Scatter: 1, 5, 8",
      "Landing (Human Lineman #2): 6, needs 4+",
    ]);
  });

  it.each([
    {
      label: "thrown player without the ball",
      mateHasBall: false,
      activeTeamId: "team1",
    },
    {
      label: "thrown player holding the ball",
      mateHasBall: true,
      activeTeamId: "team2",
    },
  ])(
    "a failed landing's Turnover depends on the ball: $label",
    async ({ mateHasBall, activeTeamId }) => {
      const { response, dice, mate } = await throwMate(LANDING_FAILS_SEED, {
        mateHasBall,
      });

      expect(dice[2]).toBe("Landing (Human Lineman #2): 1, needs 3+");
      expect(fixtureValue(mate).status).not.toBe("Active");
      expect(response.snapshot.activeTeamId).toBe(activeTeamId);
    }
  );
});
