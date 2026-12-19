import { placeBall } from "@/game/rules/balls";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it, vi } from "vitest";
import { PassController } from "../../src/game/controllers/PassController";
import { isThrowTeammateInRange } from "../../src/game/rules/throwTeammate";
import { GameEventNames, type AllEvents } from "../../src/types/events";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { forceDice } from "../utils/test-helpers";
import { board, commandBoard } from "../utils/interaction-board";

function blitzingBoard() {
  const { game, seen, act, controller } = board(
    [{ playerIndex: 0, x: 10, y: 5 }],
    [{ playerIndex: 0, x: 11, y: 5 }]
  );
  const rolled: AllEvents[typeof GameEventNames.UI_RollBlockDice][] = [];
  game.ctx.eventBus.on(GameEventNames.UI_RollBlockDice, (data) => {
    rolled.push(data);
  });
  act(0, "blitz");
  return { game, seen, controller, rolled };
}

async function aimTeamMateAfterWalk(aim: { x: number; y: number }) {
  const { game, controller, seen, act } = board(
    [
      { playerIndex: 0, x: 12, y: 5, skills: [SkillType.THROW_TEAM_MATE] },
      { playerIndex: 1, x: 9, y: 5, skills: [SkillType.RIGHT_STUFF] },
    ],
    [{ playerIndex: 0, x: 1, y: 9 }]
  );
  forceDice(game.ctx.rng, [6, 6, 6, 6]);
  const thrower = act(0, "throwTeamMate");
  await controller.onSquareClicked(10, 5);
  await controller.onSquareClicked(9, 5);
  await controller.onSquareClicked(aim.x, aim.y);
  return { game, controller, seen, thrower, mate: fixtureValue(game.ctx.teams[0].players[1]) };
}

describe("action plan review fixes", () => {
  it.each([
    ["no marker has Tackle", [], SkillType.DODGE],
    ["a marker has Tackle", [SkillType.TACKLE], null],
  ] as const)("marks the Dodge skill re-roll only when %s", async (_, tackle, reroll) => {
    const { controller, seen, act } = board(
      [{ playerIndex: 0, x: 10, y: 5, skills: [SkillType.DODGE] }],
      [{ playerIndex: 0, x: 11, y: 5, skills: [...tackle] }]
    );
    act(0, "move");
    await controller.onSquareClicked(9, 5);
    const rolls = fixtureValue(seen.plan).stages.flatMap((stage) => stage.rolls);
    expect(rolls).toEqual([{ kind: "dodge", name: "Dodge", target: 3, reroll }]);
  });

  it("judges each Dodge by the square it leaves when a route crosses a square twice", async () => {
    const { controller, seen, act } = board(
      [{ playerIndex: 0, x: 8, y: 5, skills: [SkillType.DODGE] }],
      [
        { playerIndex: 0, x: 7, y: 5 },
        { playerIndex: 1, x: 11, y: 5, skills: [SkillType.TACKLE] },
      ]
    );
    act(0, "move");
    await controller.onSquareClicked(9, 5);
    await controller.onSquareClicked(10, 5);
    await controller.onSquareClicked(9, 5);
    const rolls = fixtureValue(seen.plan).stages.flatMap((stage) => stage.rolls);
    expect(rolls.map((roll) => [roll.kind, roll.reroll])).toEqual([
      ["dodge", SkillType.DODGE],
      ["dodge", null],
    ]);
  });

  it.each([
    ["no roll is needed", [SkillType.SQUIG_RAGE], []],
    ["the Bone Head roll passes", [SkillType.BONE_HEAD], [6]],
  ] as const)("opens a Block from one click when %s", async (_, skills, rolls) => {
    const { game, controller } = board(
      [
        { playerIndex: 0, x: 10, y: 5, skills: [...skills] },
        { playerIndex: 1, x: 9, y: 5, skills: [SkillType.SQUIG_RESTRAINT] },
      ],
      [{ playerIndex: 0, x: 11, y: 5 }]
    );
    forceDice(game.ctx.rng, [...rolls]);
    let opened = "";
    game.ctx.eventBus.on(GameEventNames.UI_BlockDialog, (dialog) => {
      opened = dialog.defenderId;
    });
    game.ctx.eventBus.on(GameEventNames.UI_RequestConfirmation, (request) => {
      game.ctx.eventBus.emit(GameEventNames.UI_ConfirmationResult, {
        actionId: request.actionId,
        confirmed: true,
      });
    });
    controller.handlePlayerClick(fixtureValue(game.ctx.teams[0].players[0]).id);
    await controller.onSquareClicked(11, 5);
    expect(opened).toBe(fixtureValue(game.ctx.teams[1].players[0]).id);
  });

  it("reopens the action menu after Squig Rage knocks down a team-mate and rolls only once", async () => {
    const { game, controller, seen, act } = board(
      [
        { playerIndex: 0, x: 10, y: 5, skills: [SkillType.SQUIG_RAGE] },
        { playerIndex: 1, x: 10, y: 4 },
        { playerIndex: 2, x: 3, y: 3 },
      ],
      [{ playerIndex: 0, x: 20, y: 9 }]
    );
    const gs = game.ctx.gameService;
    const mate = fixtureValue(game.ctx.teams[0].players[1]);
    game.ctx.teams[0].rerolls = 0;
    forceDice(game.ctx.rng, [1, 1, 1, 1, 1]);
    const squig = act(0, "move");
    const pressed: Promise<void>[] = [controller.onSquareClicked(13, 5)];
    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
    await vi.waitFor(() => {
      expect(game.pendingDecision()?.type).toBe("bite-target");
    });
    await game.execute({ type: "choose-bite-target", playerId: mate.id });
    await Promise.all(pressed);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(mate.status).not.toBe(PlayerStatus.ACTIVE);
    expect(squig.gridPosition).toEqual({ x: 10, y: 5 });
    expect(controller.selectedPlayerId).toBe(squig.id);
    expect(controller.currentActionMode).toBeNull();

    game.ctx.eventBus.emit(GameEventNames.UI_ActionSelected, {
      playerId: squig.id,
      action: "move",
    });
    expect(controller.currentActionMode).toBe("move");
    expect(gs.getState().activePlayer?.action).toBe("move");
    expect(seen.dice.filter((d) => d.includes(SkillType.SQUIG_RAGE))).toHaveLength(1);

    expect(gs.cancelAction(squig.id)).toBe(true);
    expect(gs.declareAction({ playerId: squig.id, action: "blitz" })).toBe(true);
    controller.handlePlayerClick(fixtureValue(game.ctx.teams[0].players[2]).id);
    expect(gs.hasPlayerActed(squig.id)).toBe(true);
    expect(gs.getState().turn.spend.blitzed).toHaveLength(0);
  });

  it("settles a deferred Bone Head roll before a Jump", async () => {
    const { game, controller, seen, act } = board(
      [{ playerIndex: 0, x: 10, y: 5, stats: { AG: 4 }, skills: [SkillType.BONE_HEAD] }],
      [{ playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE }]
    );
    forceDice(game.ctx.rng, [6, 6, 6]);
    const jumper = act(0, "move");
    expect(fixtureValue(seen.plan).stages[0]?.label).toBe("Before acting");
    expect(seen.dice).toEqual([]);

    game.ctx.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "jump" });
    await controller.onSquareClicked(12, 5);
    expect(seen.dice).toEqual([]);
    await controller.onSquareClicked(12, 5);

    expect(seen.dice[0]).toContain("Bone Head");
    expect(game.ctx.gameService.getState().activePlayer?.action).toBe("move");
    await vi.waitFor(() => {
      expect(jumper.gridPosition).toEqual({ x: 12, y: 5 });
    });
  });

  it("clears the planned route from the card after a Jump", async () => {
    const { game, controller, seen, act } = board(
      [{ playerIndex: 0, x: 10, y: 5, stats: { AG: 2 } }],
      [{ playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE }]
    );
    forceDice(game.ctx.rng, [6, 6, 6]);
    const jumper = act(0, "move");
    await controller.onSquareClicked(10, 6);
    expect(fixtureValue(seen.plan).squares).toBe(1);

    game.ctx.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "jump" });
    await controller.onSquareClicked(12, 5);
    expect(fixtureValue(seen.plan).squares).toBe(3);
    await controller.onSquareClicked(12, 5);

    await vi.waitFor(() => {
      expect(jumper.gridPosition).toEqual({ x: 12, y: 5 });
    });
    expect(controller.selectedPlayerId).toBe(jumper.id);
    expect(seen.plan).toBeNull();
  });

  it("blocks Go when the route's end puts the pass out of range", async () => {
    const { game, controller, seen, act } = board(
      [
        { playerIndex: 0, x: 6, y: 5, hasBall: true },
        { playerIndex: 1, x: 18, y: 5 },
      ],
      [{ playerIndex: 0, x: 1, y: 9 }]
    );
    expect(PassController.rangeValue({ x: 6, y: 5 }, { x: 18, y: 5 })).not.toBeNull();
    expect(PassController.rangeValue({ x: 4, y: 5 }, { x: 18, y: 5 })).toBeNull();
    const thrower = act(0, "pass");

    await controller.onSquareClicked(18, 5);
    expect(fixtureValue(seen.plan).blocked).toBeNull();
    controller.eventBus.emit(GameEventNames.UI_ClearMovePlan, undefined);

    controller.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "move" });
    await controller.onSquareClicked(4, 5);
    await controller.onSquareClicked(18, 5);
    expect(fixtureValue(seen.plan).blocked).toBe("The target is out of range from the end of the route.");

    await controller.onSquareClicked(18, 5);
    expect(seen.notes).toContain("The target is out of range from the end of the route.");
    expect(thrower.gridPosition).toEqual({ x: 6, y: 5 });
    expect(game.ctx.gameService.getMovementUsed(thrower.id)).toBe(0);
  });

  it("plans a run and a team-mate throw from the route's end, and throws only on Go", async () => {
    const { game, seen, thrower, mate } = await aimTeamMateAfterWalk({ x: 13, y: 5 });
    expect(thrower.gridPosition).toEqual({ x: 12, y: 5 });
    expect(seen.dice).toEqual([]);
    expect(fixtureValue(seen.plan).stages.map((stage) => [stage.label, stage.rolls, stage.notes])).toEqual([
      ["Move 2 squares", [], []],
      [
        `Throw #${String(mate.number)} ${mate.playerName}`,
        [{ kind: "throw", name: "Quick Pass", target: 4, reroll: null }],
        ["Landing 3+ after a Superb throw, 4+ otherwise, 1 worse for each marker where they land."],
      ],
    ]);
    expect(fixtureValue(seen.plan).blocked).toBeNull();

    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
    await vi.waitFor(() => {
      expect(seen.dice).toContainEqual(expect.stringContaining("Throw Team-mate"));
    });
    expect(thrower.gridPosition).toEqual({ x: 10, y: 5 });
  });

  it("blocks Go when a route edit puts the team-mate throw out of range", async () => {
    expect(isThrowTeammateInRange({ x: 10, y: 5 }, { x: 16, y: 5 })).toBe(true);
    expect(isThrowTeammateInRange({ x: 9, y: 4 }, { x: 16, y: 5 })).toBe(false);
    const { game, controller, seen, thrower } = await aimTeamMateAfterWalk({ x: 16, y: 5 });
    controller.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "move" });
    await controller.onSquareClicked(9, 4);
    expect(fixtureValue(seen.plan).blocked).toBe("The aim is out of Quick or Short range from the end of the route.");

    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
    expect(seen.notes).toContain("The aim is out of Quick or Short range from the end of the route.");
    expect(thrower.gridPosition).toEqual({ x: 12, y: 5 });
  });

  it("blocks the defender where it stands after it moves", async () => {
    const { game, seen, controller, rolled } = blitzingBoard();
    const defender = fixtureValue(game.ctx.teams[1].players[0]);

    await controller.onSquareClicked(11, 5);
    expect(fixtureValue(seen.plan).stages.at(-1)?.label).toContain("Block");
    defender.gridPosition = { x: 11, y: 4 };
    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);

    await vi.waitFor(() => {
      expect(rolled.map((roll) => roll.defenderId)).toEqual([defender.id]);
    });
  });

  it("stops with a reason when the defender moves out of reach", async () => {
    const { game, seen, controller, rolled } = blitzingBoard();

    await controller.onSquareClicked(11, 5);
    fixtureValue(game.ctx.teams[1].players[0]).gridPosition = { x: 13, y: 5 };
    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);

    await vi.waitFor(() => {
      expect(seen.notes).toContain("The target moved out of reach. Pick a new one.");
    });
    expect(rolled).toEqual([]);
  });

  it("lists the catch when a bomb is aimed at an opponent", async () => {
    const { game, seen, act, controller } = board(
      [{ playerIndex: 0, x: 5, y: 5, skills: [SkillType.BOMBARDIER] }],
      [{ playerIndex: 0, x: 10, y: 5 }]
    );
    act(0, "throwBomb");
    game.ctx.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "bomb" });
    await controller.onSquareClicked(10, 5);

    const caught = fixtureValue(seen.plan).stages.find((stage) => stage.label.startsWith("Caught by"));
    expect(caught?.rolls).toEqual([{ kind: "catch", name: "Catch", target: 3, reroll: null }]);
  });

  it("turns a planned Blitz into a planned Foul when a downed opponent is clicked", async () => {
    const { game, seen, act, controller } = board(
      [{ playerIndex: 0, x: 10, y: 5, skills: [SkillType.BONE_HEAD] }],
      [{ playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE }]
    );
    forceDice(game.ctx.rng, [6, 1, 1]);
    act(0, "blitz");
    await controller.onSquareClicked(11, 5);

    expect(seen.dice).toEqual([]);
    expect(fixtureValue(seen.plan).title).toBe("Foul");
    expect(fixtureValue(seen.plan).stages.map((stage) => stage.label)).toEqual([
      "Before acting",
      expect.stringContaining("Foul"),
    ]);

    await controller.onSquareClicked(11, 5);
    await vi.waitFor(() => {
      expect(seen.dice.length).toBeGreaterThan(1);
    });
    expect(seen.dice[0]).toContain("Bone Head");
    expect(seen.notes.filter((note) => note.startsWith("Cannot declare"))).toEqual([]);
  });

  it("blocks a pass plan whose route never reaches the ball", async () => {
    const { game, seen, act, controller } = board(
      [
        { playerIndex: 0, x: 6, y: 5 },
        { playerIndex: 1, x: 12, y: 5 },
      ],
      [{ playerIndex: 0, x: 1, y: 9 }]
    );
    placeBall(game.ctx.gameService.getState(), 0, { x: 7, y: 6 });
    const passer = act(0, "pass");

    await controller.onSquareClicked(7, 5);
    await controller.onSquareClicked(12, 5);
    expect(fixtureValue(seen.plan).blocked).toBe("They need the ball first. Route them over it.");
    await controller.onSquareClicked(12, 5);
    expect(passer.gridPosition).toEqual({ x: 6, y: 5 });

    controller.eventBus.emit(GameEventNames.UI_ClearMovePlan, undefined);
    controller.eventBus.emit(GameEventNames.UI_ClearMovePlan, undefined);
    controller.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "move" });
    await controller.onSquareClicked(7, 6);
    await controller.onSquareClicked(12, 5);
    expect(fixtureValue(seen.plan).blocked).toBeNull();
  });

  it("says the foul's armour target counts every assist", async () => {
    const { seen, act, controller } = board(
      [
        { playerIndex: 0, x: 5, y: 5 },
        { playerIndex: 1, x: 7, y: 5 },
      ],
      [{ playerIndex: 0, x: 6, y: 5, status: PlayerStatus.PRONE }]
    );
    act(0, "foul");
    await controller.onSquareClicked(6, 5);

    const foul = fixtureValue(seen.plan).stages.find((stage) => stage.label.startsWith("Foul"));
    expect(foul?.rolls.map((roll) => roll.name)).toEqual(["Armour, all assists"]);
  });

  it("refuses Go once a failed Bone Head roll has ended the activation", async () => {
    const { game, controller, seen } = commandBoard(
      [
        { playerIndex: 0, x: 10, y: 5, skills: [SkillType.BONE_HEAD] },
        { playerIndex: 1, x: 3, y: 3 },
      ],
      [{ playerIndex: 0, x: 20, y: 9 }]
    );
    fixtureValue(game.ctx.teams[0]).rerolls = 0;
    forceDice(game.ctx.rng, [1]);
    game.ctx.eventBus.on(GameEventNames.UI_RequestConfirmation, (request) => {
      game.ctx.eventBus.emit(GameEventNames.UI_ConfirmationResult, { actionId: request.actionId, confirmed: true });
    });
    const execute = game.execute.bind(game);
    let release = () => undefined;
    const queued = new Promise<undefined>((resolve) => {
      release = () => resolve(undefined);
    });
    game.execute = async (command) => {
      if (command.type === "declare-action") await queued;
      return execute(command);
    };
    const ogre = fixtureValue(game.ctx.teams[0].players[0]);
    controller.handlePlayerClick(ogre.id);
    await controller.onSquareClicked(11, 5);
    await controller.onSquareClicked(12, 5);
    release();
    await vi.waitFor(() => {
      expect(game.ctx.gameService.hasPlayerActed(ogre.id)).toBe(true);
    });

    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);

    expect(seen.notes).toContain("This player has already acted this turn.");
    expect(controller.selectedPlayerId).toBeNull();
    expect(ogre.gridPosition).toEqual({ x: 10, y: 5 });
  });
});
