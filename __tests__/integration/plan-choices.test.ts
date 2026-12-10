import { describe, expect, it, vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GameEventNames, type AllEvents } from "../../src/types/events";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { forceDice } from "../utils/test-helpers";
import { board } from "../utils/interaction-board";

const FAR_AWAY: PlayerPlacement[] = [{ playerIndex: 0, x: 1, y: 9 }];

function triggered(game: ReturnType<typeof board>["game"]): string[] {
  const effects: string[] = [];
  game.ctx.eventBus.on(GameEventNames.SkillTriggered, ({ effect }) => {
    effects.push(effect);
  });
  return effects;
}

function stepsShown(game: ReturnType<typeof board>["game"]): string[][] {
  const shown: string[][] = [];
  game.ctx.eventBus.on(GameEventNames.UI_UpdateActionSteps, ({ steps }) => {
    shown.push(steps.map((step) => step.id));
  });
  return shown;
}

async function aimTeamMate(
  throwerSkills: SkillType[],
  mateSkills: SkillType[],
  choice: Partial<AllEvents[typeof GameEventNames.UI_ActionSelected]>
) {
  const setup = board(
    [
      { playerIndex: 0, x: 10, y: 5, skills: throwerSkills },
      { playerIndex: 1, x: 11, y: 5, skills: [SkillType.RIGHT_STUFF, ...mateSkills] },
    ],
    FAR_AWAY
  );
  forceDice(setup.game.ctx.rng, [6, 6, 6, 6, 6, 6]);
  const thrower = fixtureValue(setup.game.ctx.teams[0].players[0]);
  setup.controller.handlePlayerClick(thrower.id);
  setup.game.ctx.eventBus.emit(GameEventNames.UI_ActionSelected, { playerId: thrower.id, action: "throwTeamMate", ...choice });
  await setup.controller.onSquareClicked(11, 5);
  await setup.controller.onSquareClicked(13, 5);
  return setup;
}

describe("choices the plan offers", () => {
  it.each([
    [{ teamMateMode: "kick" } as const, "Kick Team-mate", "Kick #"],
    [{}, "Throw Team-mate", "Throw #"],
  ])("launches the team-mate the way the menu button chose (%o)", async (choice, title, stage) => {
    const { game, seen } = await aimTeamMate([SkillType.THROW_TEAM_MATE, SkillType.KICK_TEAM_MATE], [], choice);
    const plan = fixtureValue(seen.plan);
    expect([plan.title, plan.stages.at(-1)?.label.slice(0, stage.length)]).toEqual([title, stage]);

    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
    await vi.waitFor(() => {
      expect(seen.dice).toContainEqual(expect.stringContaining(title));
    });
  });

  it.each([
    ["east", "Swoop: travels by the Throw-in Template facing east", 1],
    ["plain", "Swoop: travels by the Throw-in Template facing east", 0],
  ] as const)("sends the Swoop facing picked on the plan card (%s)", async (pick, effect, count) => {
    const { game, seen } = await aimTeamMate([SkillType.THROW_TEAM_MATE], [SkillType.SWOOP], {});
    const effects = triggered(game);
    expect(fixtureValue(seen.plan).choice?.options.map((option) => option.pick)).toEqual(["plain", "north", "east", "south", "west"]);

    game.ctx.eventBus.emit(GameEventNames.UI_PickFinish, { pick });
    expect(fixtureValue(seen.plan).choice?.picked).toBe(pick);
    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
    const mate = fixtureValue(game.ctx.teams[0].players[1]);
    await vi.waitFor(() => {
      expect(mate.gridPosition).not.toEqual({ x: 11, y: 5 });
    });
    expect(effects.filter((text) => text === effect)).toHaveLength(count);
  });

  it.each([
    { pick: "hailMary", roll: "Hail Mary", notes: ["Never accurate, and it cannot be intercepted."], hailMarys: 1 },
    { pick: "plain", roll: "Short Pass", notes: [], hailMarys: 0 },
  ] as const)("throws a Hail Mary inside the Range Ruler only when it is picked ($pick)", async ({ pick, roll, notes, hailMarys }) => {
    const { game, controller, seen, act } = board(
      [
        { playerIndex: 0, x: 10, y: 5, hasBall: true, skills: [SkillType.HAIL_MARY_PASS] },
        { playerIndex: 1, x: 14, y: 5 },
      ],
      FAR_AWAY
    );
    forceDice(game.ctx.rng, [6, 6, 6, 6, 6, 6, 6, 6]);
    const effects = triggered(game);
    act(0, "pass");
    await controller.onSquareClicked(14, 5);
    expect(fixtureValue(seen.plan).choice?.options.map((option) => option.pick)).toEqual(["plain", "hailMary"]);

    game.ctx.eventBus.emit(GameEventNames.UI_PickFinish, { pick });
    const throwStage = fixtureValue(seen.plan).stages.find((stage) => stage.label === "Throw");
    expect([throwStage?.rolls[0]?.name, throwStage?.notes]).toEqual([roll, notes]);
    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
    await vi.waitFor(() => {
      expect(seen.dice.length).toBeGreaterThan(0);
    });
    expect(effects.filter((text) => text.startsWith("Hail Mary Pass"))).toHaveLength(hailMarys);
  });

  it("leaves the ball in a square next to the carrier during a Move, without a turnover", async () => {
    const { game, controller, act } = board(
      [{ playerIndex: 0, x: 10, y: 5, hasBall: true, skills: [SkillType.FUMBLEROOSKI] }],
      FAR_AWAY
    );
    const shown = stepsShown(game);
    const carrier = act(0, "move");
    await controller.onSquareClicked(11, 5);
    await controller.onSquareClicked(11, 5);
    await vi.waitFor(() => {
      expect(carrier.gridPosition).toEqual({ x: 11, y: 5 });
    });
    expect(shown.at(-1)).toEqual(["move", "fumblerooski"]);

    game.ctx.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "fumblerooski" });
    await controller.onSquareClicked(10, 5);
    const state = game.ctx.gameService.getState();
    expect([state.balls[0].at, state.activePlayer?.id, shown.at(-1)]).toEqual([{ x: 10, y: 5 }, carrier.id, ["move"]]);
  });
});
