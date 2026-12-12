import { assert, describe, expect, it } from "vitest";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { PlayerCondition } from "../../src/types/Player";
import { SkillType as S } from "../../src/types/Skills";
import { context } from "../../src/simulation/ai/activationContext";
import { readBoard } from "../../src/simulation/ai/board";
import { blockFrom } from "../../src/simulation/ai/blockActivations";
import { markRisk, stripChance } from "../../src/simulation/ai/latePlans";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { fieldPlayer } from "./fixtures";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { enumerateDecision } from "../../src/simulation/candidates";
import { chooseAndExecute } from "./every-option/harness";
import { at, board, blockBy, reach, reaction } from "./every-option/setup";

interface Match {
  small: number;
  big: number;
  skills?: PlayerPlacement["skills"];
  conditions?: PlayerCondition[];
  guards?: S[];
  assist?: "attack" | "defence";
}

function matchup({
  small,
  big,
  skills = [S.DAUNTLESS],
  guards = [],
  conditions = [],
  assist,
}: Match) {
  const game = board({
    team1Placements: [
      at(0, [10, 5], { stats: { ST: small }, skills: [S.BLOCK, ...skills] }),
      ...(assist === "attack" ? [at(1, [12, 5])] : []),
    ],
    team2Placements: [
      at(0, [11, 5], {
        stats: { ST: big },
        skills: guards,
        conditions,
        hasBall: true,
      }),
      ...(assist === "defence" ? [at(1, [9, 5])] : []),
    ],
  });
  const forTeam = (us: string) =>
    context({
      board: readBoard(game, us),
      w: DEFAULT_WEIGHTS,
      available: new Map(),
    });
  const c = forTeam(game.ctx.teams[0].id);
  const defending = forTeam(game.ctx.teams[1].id);
  const attacker = fieldPlayer(c.board.ours[0]);
  const target = fieldPlayer(defending.board.ours[0]);
  const hit = { c, attacker, target, from: attacker.gridPosition };
  return {
    block: blockFrom(hit),
    blitz: blockFrom({ ...hit, blitz: true }),
    exposed: markRisk(defending, target, target.gridPosition) / 2,
    distant: stripChance(defending, target, { x: 14, y: 5 }),
  };
}

describe("block odds from either side of the ball", () => {
  it.each([
    [1, 3, 3 / 8],
    [1, 5, 1 / 4],
    [2, 3, 11 / 24],
    [2, 5, 5 / 16],
    [1, 6, 1 / 8],
    [3, 3, 1 / 2],
  ])("prices Dauntless at ST %i against ST %i", (small, big, chance) => {
    const { block, exposed } = matchup({ small, big });
    expect(block.knockdown).toBeCloseTo(chance);
    expect(exposed).toBeCloseTo(chance);
  });

  it("keeps the original uphill dice without Dauntless", () => {
    const { exposed } = matchup({ small: 1, big: 3, skills: [] });
    expect(exposed).toBeCloseTo(1 / 8);
  });

  it("counts a defensive assist even when Dauntless matches the carrier", () => {
    const { block, exposed } = matchup({ small: 1, big: 3, assist: "defence" });
    expect(block.knockdown).toBeCloseTo(5 / 24);
    expect(exposed).toBeCloseTo(5 / 24);
  });

  it("keeps an offensive assist on both branches of the strength roll", () => {
    const { block } = matchup({ small: 1, big: 3, assist: "attack" });
    expect(block.knockdown).toBeCloseTo(7 / 12);
  });

  it("adds Horns after Dauntless only on a blitz", () => {
    const { block, blitz, exposed, distant } = matchup({
      small: 1,
      big: 5,
      skills: [S.DAUNTLESS, S.HORNS],
    });
    expect(block.knockdown).toBeCloseTo(1 / 4);
    expect(blitz.knockdown).toBeCloseTo(1 / 3);
    expect(distant).toBeCloseTo(1 / 3);
    expect(exposed).toBeCloseTo(1 / 4);
  });

  it("a cancelled block drops neither player", () => {
    const plain = matchup({ small: 1, big: 3 });
    const guarded = matchup({ small: 1, big: 3, guards: [S.FOUL_APPEARANCE] });
    expect(guarded.block.knockdown).toBeCloseTo(
      (plain.block.knockdown * 5) / 6
    );
    expect(guarded.block.attackerDown).toBeCloseTo(
      (plain.block.attackerDown * 5) / 6
    );
    expect(guarded.exposed).toBeCloseTo(5 / 16);
  });
});

describe("the ball coming loose", () => {
  const match = { small: 3, big: 3, skills: [S.STRIP_BALL] };

  it("counts a pushed carrier separately from a knockdown", () => {
    const { block, exposed } = matchup({
      ...match,
      guards: [S.DODGE, S.BLOCK],
    });
    expect(block.knockdown).toBeCloseTo(1 / 6);
    expect(block.strip).toBeCloseTo(3 / 6);
    expect(exposed).toBeCloseTo(4 / 6);
  });

  it.each([S.SURE_HANDS, S.MONSTROUS_MOUTH, S.STAND_FIRM])(
    "%s protects against an ordinary strip",
    (guard) => {
      const { block, exposed } = matchup({ ...match, guards: [guard] });
      expect(block.strip).toBe(0);
      expect(exposed).toBeCloseTo(1 / 2);
    }
  );

  it("Juggernaut overrides Stand Firm and turns Both Down into a push on a blitz", () => {
    const { block, blitz } = matchup({
      ...match,
      skills: [S.STRIP_BALL, S.JUGGERNAUT],
      guards: [S.STAND_FIRM],
    });
    expect(block.strip).toBe(0);
    expect(blitz.strip).toBeCloseTo(3 / 6);
    expect(blitz.knockdown).toBeCloseTo(2 / 6);
  });

  it("a distracted carrier cannot use active defences", () => {
    const { block } = matchup({
      ...match,
      conditions: [PlayerCondition.DISTRACTED],
      guards: [S.SURE_HANDS, S.DODGE, S.BLOCK],
    });
    expect(block.strip).toBeCloseTo(2 / 6);
    expect(block.knockdown).toBeCloseTo(3 / 6);
  });

  it("a Ball and Chain swing ignores Foul Appearance", () => {
    const { block } = matchup({
      ...match,
      skills: [S.BALL_AND_CHAIN],
      guards: [S.FOUL_APPEARANCE],
    });
    expect(block.knockdown).toBeCloseTo(1 / 2);
  });
});

const hatred = (parameter: string) => [{ type: S.HATRED, parameter }];

describe("Hatred", () => {
  it("rerolls a single skull against the named kind of opponent", () => {
    const { block, exposed } = matchup({
      small: 3,
      big: 3,
      skills: hatred("All"),
    });
    expect(exposed).toBeCloseTo(7 / 12);
    expect(block.attackerDown).toBeCloseTo(1 / 36);
    expect(block.knockdown).toBeCloseTo(7 / 12);
  });

  it("leaves a second skull alone on a two-die block", () => {
    const { block } = matchup({ small: 4, big: 3, skills: hatred("All") });
    expect(block.attackerDown).toBeCloseTo(1 / 216);
  });

  it("does not help against another kind of opponent", () => {
    const { block } = matchup({ small: 3, big: 3, skills: hatred("Tree") });
    expect(block.attackerDown).toBeCloseTo(1 / 6);
  });
});

it("Trickster can turn a Dauntless block back into an uphill block", async () => {
  const game = await reach(
    {
      setup: {
        activeTeam: "team2",
        team1Placements: [
          at(0, [10, 5], {
            stats: { ST: 3 },
            skills: [S.TRICKSTER],
            hasBall: true,
          }),
        ],
        team2Placements: [
          at(0, [11, 5], { stats: { ST: 1 }, skills: [S.BLOCK, S.DAUNTLESS] }),
        ],
      },
      script: blockBy(1),
    },
    reaction(S.TRICKSTER)
  );
  const point = await enumerateDecision(game, null);
  const { command, response } = await chooseAndExecute(
    game,
    createPlannerCoach(),
    point
  );
  expect(command).toMatchObject({ type: "use-reaction", accept: true });
  expect(response.ok).toBe(true);
  const pending = game.pendingDecision();
  assert(pending?.type === "block-dice");
  expect(pending.options).toHaveLength(3);
});
