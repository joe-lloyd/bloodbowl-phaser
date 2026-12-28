import { afterEach, vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import type { IGameService } from "../../src/services/interfaces/IGameService";
import { NetworkedGameService } from "../../src/network/NetworkedGameService";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GameplayInteractionController } from "../../src/game/controllers/interaction/GameplayInteractionController";
import { MovementValidator } from "../../src/game/validators/MovementValidator";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames, type ActionType, type AllEvents } from "../../src/types/events";
import type { InteractionMarker, InteractionPitch } from "../../src/game/controllers/interaction/ports";
import type { PlayerPlacement } from "../../src/types/Scenario";

type Plan = AllEvents[typeof GameEventNames.UI_ActionPlan];

let destroy: (() => void) | null = null;
afterEach(() => {
  destroy?.();
  destroy = null;
});

function quietPitch(): InteractionPitch {
  const marker: InteractionMarker = { destroy: vi.fn<(...args: []) => undefined>(), setName: () => marker };
  return {
    worldToGrid: (x: number, y: number) => ({ x, y }),
    getPixelPosition: (x: number, y: number) => ({ x, y }),
    highlightSquare: () => marker,
    clearPassVisualization: vi.fn<(...args: []) => undefined>(),
    clearLayer: vi.fn<(...args: unknown[]) => undefined>(),
    drawJumpTargets: vi.fn<(...args: unknown[]) => undefined>(),
    drawMovementPath: vi.fn<(...args: unknown[]) => undefined>(),
    drawRangeOverlay: vi.fn<(...args: unknown[]) => undefined>(),
    drawSprintRisks: vi.fn<(...args: unknown[]) => undefined>(),
    drawTackleZones: vi.fn<(...args: unknown[]) => undefined>(),
    drawPassZones: vi.fn<(...args: unknown[]) => undefined>(),
    drawPassLine: vi.fn<(...args: unknown[]) => undefined>(),
    drawInterceptZone: vi.fn<(...args: unknown[]) => undefined>(),
    drawHandoffTargets: vi.fn<(...args: unknown[]) => undefined>(),
    highlightHoverSquare: vi.fn<(...args: unknown[]) => undefined>(),
    drawAssistRings: vi.fn<(...args: unknown[]) => undefined>(),
    drawInterceptionRolls: vi.fn<(...args: unknown[]) => undefined>(),
    clearHighlights: vi.fn<(...args: []) => undefined>(),
    clearPath: vi.fn<(...args: []) => undefined>(),
    clearHover: vi.fn<(...args: []) => undefined>(),
  };
}

function scenario(
  team1Placements: PlayerPlacement[],
  team2Placements: PlayerPlacement[],
  ballPosition?: { x: number; y: number }
) {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "action-plan-review",
      name: "Action plan review cases",
      description: "Boards for the plan card regressions",
      setup: {
        team1Placements,
        team2Placements,
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ...(team1Placements.every((p) => !p.hasBall) && {
          ballPosition: ballPosition ?? { x: 1, y: 1 },
        }),
      },
    },
  });
}

export function board(...args: Parameters<typeof scenario>) {
  const game = scenario(...args);
  return interactionBoard(game, game.ctx.gameService);
}

export function commandBoard(...args: Parameters<typeof scenario>) {
  const game = scenario(...args);
  return interactionBoard(game, new NetworkedGameService({
    inner: game.ctx.gameService,
    dispatch: (command) => game.execute(command),
    pendingDecision: () => game.pendingDecision(),
    eventBus: game.ctx.eventBus,
  }));
}

function interactionBoard(game: HeadlessGame, gameService: IGameService) {
  const controller = new GameplayInteractionController({
    scene: {
      teams: game.ctx.teams,
      team1: game.ctx.teams[0],
      team2: game.ctx.teams[1],
      kickingTeam: game.ctx.teams[1],
      events: { on: vi.fn<(...args: unknown[]) => unknown>(), off: vi.fn<(...args: unknown[]) => unknown>() },
      highlightPlayer: vi.fn<(...args: unknown[]) => undefined>(),
      unhighlightPlayer: vi.fn<(...args: unknown[]) => undefined>(),
      cameras: { main: { worldView: { x: 0, y: 0 }, zoom: 1 } },
      scale: { width: 800, height: 600 },
    },
    gameService,
    eventBus: game.ctx.eventBus,
    pitch: quietPitch(),
    movementValidator: new MovementValidator(),
  });
  destroy = () => {
    controller.destroy();
  };
  const { eventBus } = game.ctx;
  const seen: { plan: Plan; notes: string[]; dice: string[] } = { plan: null, notes: [], dice: [] };
  eventBus.on(GameEventNames.UI_ActionPlan, (plan) => {
    seen.plan = plan;
  });
  eventBus.on(GameEventNames.UI_Notification, (note) => {
    seen.notes.push(note);
  });
  eventBus.on(GameEventNames.DiceRoll, (roll) => {
    seen.dice.push(roll.description);
  });
  const act = (index: number, action: ActionType) => {
    const id = fixtureValue(game.ctx.teams[0].players[index]).id;
    controller.handlePlayerClick(id);
    eventBus.emit(GameEventNames.UI_ActionSelected, { playerId: id, action });
    return fixtureValue(game.ctx.teams[0].players[index]);
  };
  return { game, controller, seen, act };
}
