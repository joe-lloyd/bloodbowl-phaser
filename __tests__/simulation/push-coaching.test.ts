import { describe, expect, it } from "vitest";
import { PositionKeyWord, TraitKeyWord } from "../../src/types/Player";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { SkillType as S } from "../../src/types/Skills";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { chooseAndExecute } from "./every-option/harness";
import {
  type Plan,
  at,
  blockBy,
  ourId,
  theirId,
  reach,
  reaction,
} from "./every-option/setup";

async function choose(game: HeadlessGame) {
  const point = await enumerateDecision(game, null);
  const picked = await chooseAndExecute(game, createPlannerCoach(), point);
  expect(picked.response.ok).toBe(true);
  return picked;
}

async function settledScore(
  game: HeadlessGame,
  response: Awaited<ReturnType<typeof choose>>["response"]
) {
  if (response.pendingDecision?.type !== "follow-up")
    return response.snapshot.score;
  const follow = await choose(game);
  return follow.response.snapshot.score;
}

const pushing = (plan: Plan) =>
  reach(plan, (pending) => pending.type === "push-direction");

function hungryCarrier(thrall: [number, number]) {
  return reach(
    {
      setup: {
        team1Placements: [
          at(0, [18, 4], { hasBall: true, skills: [S.BLOODLUST] }),
          at(1, thrall),
        ],
        team2Placements: [at(0, [19, 5])],
      },
      script: (game) => {
        const mate = fixtureValue(game.ctx.teams[0].players[1]);
        mate.keywords = [TraitKeyWord.THRALL, PositionKeyWord.LINEMAN];
        return [
          { type: "declare-action", playerId: ourId(game, 0), action: "block" },
          { type: "use-reaction", accept: false },
          {
            type: "block",
            attackerId: ourId(game, 0),
            defenderId: theirId(game, 0),
          },
        ];
      },
      face: "push",
    },
    (pending) => pending.type === "follow-up"
  );
}

describe("Scoring from a push", () => {
  it("stays with the Thrall when Bloodlust would cost the ball at the line", async () => {
    const game = await hungryCarrier([17, 4]);
    const { command } = await choose(game);
    expect(command).toEqual({ type: "choose-follow-up", followUp: false });
  });

  it("follows into the end zone when the Thrall can feed the carrier there", async () => {
    const game = await hungryCarrier([18, 6]);
    const { command } = await choose(game);
    expect(command).toEqual({ type: "choose-follow-up", followUp: true });
  });

  it.each([
    { x: 18, followUp: true, score: 1 },
    { x: 17, followUp: false, score: 0 },
  ])(
    "follows with the ball from column $x only to score",
    async ({ x, followUp, score }) => {
      const game = await reach(
        {
          setup: {
            team1Placements: [at(0, [x, 4], { hasBall: true })],
            team2Placements: [at(0, [x + 1, 5])],
          },
          script: blockBy(0),
          face: "push",
        },
        (pending) => pending.type === "follow-up"
      );
      const { command, response } = await choose(game);
      expect(command).toEqual({ type: "choose-follow-up", followUp });
      expect(response.snapshot.score).toEqual({
        team1: score,
        team2: 0,
      });
    }
  );

  it.each([
    { face: "push", skills: [], x: 19, score: 1 },
    { face: "pow-dodge", skills: [], x: 19, score: 1 },
    { face: "pow-dodge", skills: [S.TACKLE], x: 17, score: 0 },
  ] as const)(
    "uses Side Step on $face against $skills",
    async ({ face, skills, x, score }) => {
      const game = await reach(
        {
          setup: {
            activeTeam: "team2",
            team1Placements: [
              at(0, [18, 5], { skills: [S.SIDESTEP, S.DODGE], hasBall: true }),
            ],
            team2Placements: [at(0, [19, 5], { skills: [...skills] })],
          },
          script: blockBy(1),
          face,
        },
        reaction(S.SIDESTEP)
      );
      await choose(game);
      const { command, response } = await choose(game);
      expect(command).toMatchObject({
        type: "choose-push-direction",
        x,
      });
      expect(await settledScore(game, response)).toEqual({
        team1: score,
        team2: 0,
      });
    }
  );

  it("uses Grab without putting the other carrier over the line", async () => {
    const game = await pushing({
      setup: {
        team1Placements: [at(0, [1, 4], { skills: [S.GRAB] })],
        team2Placements: [at(0, [1, 5], { hasBall: true })],
      },
      script: blockBy(0),
      face: "push",
    });
    const { response } = await choose(game);
    expect(await settledScore(game, response)).toEqual({ team1: 0, team2: 0 });
  });
});

describe("Taunt away from goal", () => {
  it.each([
    { face: "push", accept: true },
    { face: "pow", accept: false },
  ] as const)(
    "checks if we can keep marking their carrier after a $face",
    async ({ face, accept }) => {
      const game = await reach(
        {
          setup: {
            activeTeam: "team2",
            team1Placements: [at(0, [10, 5], { skills: [S.TAUNT] })],
            team2Placements: [at(0, [11, 5], { hasBall: true })],
          },
          script: blockBy(1),
          face,
        },
        reaction(S.TAUNT)
      );
      const { command } = await choose(game);
      expect(command).toEqual({ type: "use-reaction", accept });
    }
  );

  it.each([
    { x: 9, accept: false },
    { x: 12, accept: true },
  ])(
    "considers the mark on our carrier at column $x",
    async ({ x, accept }) => {
      const game = await reach(
        {
          setup: {
            activeTeam: "team2",
            team1Placements: [
              at(0, [10, 5], { skills: [S.TAUNT] }),
              at(1, [x, 6], { hasBall: true }),
            ],
            team2Placements: [at(0, [11, 5])],
          },
          script: blockBy(1),
          face: "push",
        },
        reaction(S.TAUNT)
      );
      const { command } = await choose(game);
      expect(command).toEqual({
        type: "use-reaction",
        accept,
      });
    }
  );
});

function frenzyPush(skills: S[]) {
  return pushing({
    setup: {
      team1Placements: [at(0, [10, 5], { skills: [S.FRENZY] }), at(1, [13, 4])],
      team2Placements: [at(0, [11, 5], { skills, hasBall: true })],
    },
    script: blockBy(0),
    face: "push",
    reactions: true,
  });
}

describe("Fend", () => {
  it("is used by the computer coach when its player is pushed", async () => {
    const game = await reach(
      {
        setup: {
          activeTeam: "team2",
          team1Placements: [at(0, [10, 5], { skills: [S.FEND] })],
          team2Placements: [at(0, [11, 5], { skills: [S.FRENZY] })],
        },
        script: blockBy(1),
        face: "push",
      },
      reaction(S.FEND)
    );
    const { command } = await choose(game);
    expect(command).toEqual({ type: "use-reaction", accept: true });
  });
});

describe("Frenzy", () => {
  it("uses the assist when Juggernaut cancels Fend on a Blitz", async () => {
    const game = await pushing({
      setup: {
        team1Placements: [
          at(0, [10, 5], { skills: [S.FRENZY, S.JUGGERNAUT] }),
          at(1, [13, 4]),
        ],
        team2Placements: [at(0, [11, 5], { skills: [S.FEND], hasBall: true })],
      },
      script: (g) => [
        { type: "declare-action", playerId: ourId(g, 0), action: "blitz" },
        { type: "block", attackerId: ourId(g, 0), defenderId: theirId(g, 0) },
      ],
      face: "push",
    });
    const { response } = await choose(game);
    expect(response.pendingDecision).toMatchObject({
      type: "block-dice",
      options: [{}, {}],
    });
  });

  it("pushes into an assist to get two dice on the second block", async () => {
    const game = await frenzyPush([]);
    const { response } = await choose(game);
    expect(response.pendingDecision).toMatchObject({
      type: "block-dice",
      options: [{}, {}],
    });
  });
  it("ignores the assist when Fend prevents the second block", async () => {
    const game = await frenzyPush([S.FEND]);
    const { command, response } = await choose(game);
    expect(response.pendingDecision).toBeNull();
    expect(command).toMatchObject({ type: "choose-push-direction", y: 6 });
  });
});
