import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type PlayerPlacement, type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import type {
  CommandResponse,
  HeadlessCommand as Command,
} from "../../src/headless/protocol";

interface Setup {
  mate: Omit<PlayerPlacement, "playerIndex">;
  thrower?: { x: number; y: number };
  ball?: { x: number; y: number };
}

function scenario({
  mate,
  thrower = { x: 4, y: 5 },
  ball = { x: 15, y: 2 },
}: Setup): Scenario {
  return {
    id: "ttm-rules",
    name: "Throw Team-mate rules",
    description: "",
    setup: {
      team1Placements: [
        { playerIndex: 0, ...thrower, skills: [SkillType.THROW_TEAM_MATE] },
        {
          playerIndex: 1,
          ...mate,
          skills: [SkillType.RIGHT_STUFF, ...(mate.skills ?? [])],
        },
        { playerIndex: 2, x: 1, y: 9 },
      ],
      team2Placements: [{ playerIndex: 0, x: 16, y: 9 }],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: ball,
    },
  };
}

async function play(game: HeadlessGame, commands: Command[]) {
  const events: CommandResponse["events"] = [];
  let response: CommandResponse | undefined;
  for (const command of commands) {
    response = await game.execute(command);
    events.push(...response.events);
    while (response.pendingDecision?.type === "reroll") {
      response = await game.execute({ type: "use-reroll", accept: false });
      events.push(...response.events);
    }
  }
  const dice = events
    .filter((e) => e.name === "diceRoll")
    .map(
      (e) => z.object({ description: z.string() }).parse(e.data).description
    );
  return { response: fixtureValue(response), dice };
}

function ids(game: HeadlessGame) {
  const [thrower, mate] = game.ctx.teams[0].players;
  return {
    throwerId: fixtureValue(thrower).id,
    teammateId: fixtureValue(mate).id,
  };
}

const declare = (playerId: string): Command => ({
  type: "declare-action",
  playerId,
  action: "throwTeamMate",
});

async function throwFrom(
  seed: number,
  opts: Setup & { aim: { x: number; y: number }; swoopFacing?: "north" }
) {
  const game = new HeadlessGame({ scenario: scenario(opts), seed });
  const { throwerId, teammateId } = ids(game);
  const result = await play(game, [
    declare(throwerId),
    {
      type: "throw-teammate",
      throwerId,
      teammateId,
      ...opts.aim,
      ...(opts.swoopFacing && { swoopFacing: opts.swoopFacing }),
    },
  ]);
  const mate = result.response.snapshot.teams[0]?.players[1];
  return { ...result, mate: fixtureValue(mate) };
}

async function offersThrowTeamMate(mate: Setup["mate"]) {
  const game = new HeadlessGame({ scenario: scenario({ mate }), seed: 1 });
  const response = await game.execute({ type: "legal-actions" });
  const thrower = fixtureValue(response.legalActions).players.find(
    (p) => p.playerId === ids(game).throwerId
  );
  return fixtureValue(thrower).actions.includes("throwTeamMate");
}

const NATURAL_SIX_SEED = 4;

const SUPERB_SCATTER_OFF_SEED = 1;

const EDGE = {
  thrower: { x: 4, y: 1 },
  mate: { x: 5, y: 1 },
  aim: { x: 7, y: 0 },
};

describe("declaring Throw Team-mate", () => {
  it.each([
    {
      label: "a standing team-mate in reach",
      mate: { x: 7, y: 5 },
      offered: true,
    },
    {
      label: "a standing team-mate out of reach",
      mate: { x: 16, y: 1 },
      offered: false,
    },
    {
      label: "a Prone team-mate in reach",
      mate: { x: 5, y: 5, status: PlayerStatus.PRONE },
      offered: true,
    },
  ])(
    "offers Throw Team-mate only for a team-mate in reach: $label",
    async ({ mate, offered }) => {
      expect(await offersThrowTeamMate(mate)).toBe(offered);
    }
  );

  it("lets the thrower move first and then throw", async () => {
    const game = new HeadlessGame({
      scenario: scenario({ mate: { x: 7, y: 5 } }),
      seed: NATURAL_SIX_SEED,
    });
    const { throwerId, teammateId } = ids(game);
    const { dice, response } = await play(game, [
      declare(throwerId),
      {
        type: "move",
        playerId: throwerId,
        path: [
          { x: 5, y: 5 },
          { x: 6, y: 5 },
        ],
      },
      { type: "throw-teammate", throwerId, teammateId, x: 9, y: 5 },
    ]);

    const [thrower, mate] = fixtureValue(response.snapshot.teams[0]).players;
    expect(dice[0]).toBe("Throw Team-mate (Human Lineman #1): 6, needs 4+");
    expect(fixtureValue(thrower).position).toEqual({ x: 6, y: 5 });
    expect(fixtureValue(mate).position).not.toEqual({ x: 7, y: 5 });
  });
});

describe("throwing a team-mate who is down", () => {
  it.each([
    { label: "Prone", status: PlayerStatus.PRONE },
    { label: "Stunned", status: PlayerStatus.STUNNED },
  ])(
    "throws a $label team-mate and fails the landing with no roll",
    async ({ status }) => {
      const { dice, mate, response } = await throwFrom(NATURAL_SIX_SEED, {
        mate: { x: 5, y: 5, status },
        aim: { x: 8, y: 5 },
      });

      expect(dice).toEqual([
        "Throw Team-mate (Human Lineman #1): 6, needs 5+",
        "Team-mate Scatter: 3, 2, 1",
        "Armour Roll (Human Lineman #2): 2 + 4 = 6",
      ]);
      expect(mate.status).toBe(PlayerStatus.PRONE);
      expect(mate.position).toEqual({ x: 8, y: 2 });
      expect(response.snapshot.activeTeamId).toBe("team1");
    }
  );
});

describe("a thrown player who leaves the pitch", () => {
  it("is hurt by the crowd and causes a Turnover when the scatter goes off the pitch", async () => {
    const { dice, mate, response } = await throwFrom(
      SUPERB_SCATTER_OFF_SEED,
      EDGE
    );

    expect(dice).toEqual([
      "Throw Team-mate (Human Lineman #1): 4, needs 4+",
      "Team-mate Scatter: 1, 5, 8",
      "Injury by the Crowd (Human Lineman #2): 6 + 2 = 8",
    ]);
    expect(mate.position).toBeNull();
    expect(response.snapshot.activeTeamId).toBe("team2");
  });

  it("is thrown in from where they left when they held the ball", async () => {
    const { dice, response } = await throwFrom(SUPERB_SCATTER_OFF_SEED, {
      ...EDGE,
      ball: EDGE.mate,
    });

    expect(dice.some((d) => d.startsWith("Throw-in"))).toBe(true);
    expect(response.snapshot.activeTeamId).toBe("team2");
  });

  it("goes into the crowd when a Swoop flight crosses the sideline", async () => {
    const { dice, mate, response } = await throwFrom(SUPERB_SCATTER_OFF_SEED, {
      ...EDGE,
      mate: { ...EDGE.mate, skills: [SkillType.SWOOP] },
      swoopFacing: "north",
    });

    expect(dice.some((d) => d.startsWith("Injury by the Crowd"))).toBe(true);
    expect(mate.position).toBeNull();
    expect(response.snapshot.activeTeamId).toBe("team2");
  });
});
