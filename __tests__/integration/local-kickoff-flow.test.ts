import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect, beforeEach } from "vitest";
import { GameService } from "../../src/services/GameService.js";
import { EventBus } from "../../src/services/EventBus.js";
import { SceneOrchestrator } from "../../src/game/controllers/SceneOrchestrator.js";
import { TeamBuilder } from "../utils/test-builders.js";
import { GamePhase, SubPhase } from "../../src/types/GameState.js";
import { GameEventNames } from "../../src/types/events.js";
import { RNGService } from "../../src/services/rng/RNGService.js";
import { BlockResolutionService } from "../../src/services/BlockResolutionService.js";
import { noDelay } from "../../src/game/core/GameFlowManager.js";

const TOUCHBACK_SEED = 1;

const TEAM1_SETUP: [number, number][] = [
  [6, 3],
  [6, 5],
  [6, 7],
  [4, 2],
  [4, 4],
  [4, 6],
  [4, 8],
];

function makeMockScene(team1: any, team2: any) {
  const scene: any = {
    teams: [team1, team2],
    kickingTeam: team1,
    receivingTeam: team2,
    isSetupActive: false,
    playerSprites: new Map(),
    pendingKickoffData: null,
    dugouts: new Map(),
    pitch: {
      getPixelPosition: (x: number, y: number) => ({ x: x * 60, y: y * 60 }),
      clearHighlights: () => undefined,
      clearHover: () => undefined,
      clearPath: () => undefined,
      clearKickTarget: () => undefined,
      markKickTarget: () => undefined,
    },
    time: {
      delayedCall: (_ms: number, cb: () => void) => {
        cb();
      },
    },
    tweens: { add: (_cfg: unknown) => undefined },
    startKickoffPhase: () => undefined,
    startSetupPhase: () => undefined,
    startPlayPhase: () => undefined,
    placeBallVisual: () => undefined,
    placePlayersOnPitch: () => undefined,
    highlightSetupZone: () => undefined,
    enablePlacement: () => undefined,
    disableSetupInteraction: () => undefined,
    applyPitchRepositioning: () => undefined,
    refreshDugouts: () => undefined,
    unhighlightPlayer: () => undefined,
    highlightPlayer: () => undefined,
  };
  return scene;
}

async function driveToKickoff(
  eventBus: EventBus,
  gameService: GameService,
  team1: any,
  team2: any
) {
  eventBus.emit(GameEventNames.UI_CoinFlipComplete, {
    kickingTeam: team1,
    receivingTeam: team2,
  });
  for (let i = 0; i < 7; i++)
    gameService.placePlayer(
      team1.players[i].id,
      fixtureValue(fixtureValue(TEAM1_SETUP[i])[0]),
      fixtureValue(fixtureValue(TEAM1_SETUP[i])[1])
    );
  gameService.confirmSetup("t1");
  await new Promise((r) => setTimeout(r, 20));
  for (let i = 0; i < 7; i++) {
    const [px, y] = fixtureValue(TEAM1_SETUP[i]);
    gameService.placePlayer(team2.players[i].id, 19 - px, y);
  }
  gameService.confirmSetup("t2");
  await new Promise((r) => setTimeout(r, 20));
}

describe("local play: kickoff hands the turn to the receiving team", () => {
  let eventBus: EventBus;
  let gameService: GameService;
  let team1: any;
  let team2: any;
  let scene: any;
  let orchestrator: SceneOrchestrator;

  beforeEach(() => {
    eventBus = new EventBus();
    team1 = new TeamBuilder()
      .withId("t1")
      .withName("T1")
      .withPlayers(7)
      .build();
    team2 = new TeamBuilder()
      .withId("t2")
      .withName("T2")
      .withPlayers(7)
      .build();
    const rng = new RNGService(42);
    gameService = new GameService({
      eventBus: eventBus,
      teams: [team1, team2],
      rngService: rng,
      blockResolutionService: new BlockResolutionService(rng),
      initialState: GameService.createInitialState({
        teams: [team1, team2],
        startingPhase: GamePhase.SETUP,
        startingSubPhase: SubPhase.COIN_FLIP,
      }),
      delay: noDelay,
    });
    scene = makeMockScene(team1, team2);
    orchestrator = new SceneOrchestrator({ scene, gameService, eventBus });
    orchestrator.initialize();
  });

  it("starts the receiving team's turn after the kick", async () => {
    const turnsStarted: string[] = [];
    eventBus.on(GameEventNames.TurnStarted, (turn: any) => {
      turnsStarted.push(turn.teamId);
    });

    eventBus.emit(GameEventNames.UI_CoinFlipComplete, {
      kickingTeam: team1,
      receivingTeam: team2,
    });

    for (let i = 0; i < 7; i++) {
      const [x, y] = fixtureValue(TEAM1_SETUP[i]);
      expect(
        gameService.placePlayer(fixtureValue(team1.players[i]).id, x, y)
      ).toBe(true);
    }
    gameService.confirmSetup("t1");

    await new Promise((r) => setTimeout(r, 20));
    for (let i = 0; i < 7; i++) {
      const [px, y] = fixtureValue(TEAM1_SETUP[i]);
      expect(
        gameService.placePlayer(fixtureValue(team2.players[i]).id, 19 - px, y)
      ).toBe(true);
    }
    gameService.confirmSetup("t2");

    await new Promise((r) => setTimeout(r, 20));

    expect(gameService.getPhase()).toBe(GamePhase.KICKOFF);
    expect(scene.kickingTeam.id).toBe("t1");

    gameService.selectKicker(team1.players[0].id);
    gameService.kickBall({
      isTeam1Kicking: true,
      playerId: team1.players[0].id,
      targetX: 15,
      targetY: 7,
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(gameService.getPhase()).toBe(GamePhase.PLAY);
    expect(gameService.getActiveTeamId()).toBe("t2");
    expect(turnsStarted).toContain("t2");
  });

  it("touchback kick still hands the turn over, then awards the ball", async () => {
    const bus = new EventBus();
    const t1 = new TeamBuilder()
      .withId("t1")
      .withName("T1")
      .withPlayers(7)
      .build();
    const t2 = new TeamBuilder()
      .withId("t2")
      .withName("T2")
      .withPlayers(7)
      .build();
    const rng = new RNGService(TOUCHBACK_SEED);
    const svc = new GameService({
      eventBus: bus,
      teams: [t1, t2],
      rngService: rng,
      blockResolutionService: new BlockResolutionService(rng),
      initialState: GameService.createInitialState({
        teams: [t1, t2],
        startingPhase: GamePhase.SETUP,
        startingSubPhase: SubPhase.COIN_FLIP,
      }),
      delay: noDelay,
    });
    const orch = new SceneOrchestrator({
      scene: makeMockScene(t1, t2),
      gameService: svc,
      eventBus: bus,
    });
    orch.initialize();

    bus.on(GameEventNames.KickoffEventStepStarted, () =>
      svc.skipKickoffEventStep()
    );

    let touchback = false;
    bus.on(GameEventNames.TouchbackAwarded, () => (touchback = true));
    await driveToKickoff(bus, svc, t1, t2);
    expect(svc.getPhase()).toBe(GamePhase.KICKOFF);

    svc.kickBall({
      isTeam1Kicking: true,
      playerId: fixtureValue(t1.players[0]).id,
      targetX: 7,
      targetY: 7,
    });
    await new Promise((r) => setTimeout(r, 50));

    expect(svc.getPhase()).toBe(GamePhase.PLAY);
    expect(svc.getActiveTeamId()).toBe("t2");
    expect(touchback).toBe(true);
    expect(svc.isTouchbackPending()).toBe(true);

    expect(svc.awardTouchback(fixtureValue(t2.players[0]).id)).toBe(true);
    expect(svc.isTouchbackPending()).toBe(false);
    orch.destroy();
  });
});
