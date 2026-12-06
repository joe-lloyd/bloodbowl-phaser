import { fixtureValue } from "../../src/testing/fixtureValue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOnlineMatch } from "../../src/network/OnlineMatch";
import { createInMemoryTransportPair } from "../../src/network/transport";
import { GameEventNames } from "../../src/types/events";
import { reopenBlockChoice } from "../../src/network/reopenBlockChoice";
import { matchResumeSchema } from "../../src/boundary/schemas/MatchResume";
import { gameSnapshotSchema } from "../../src/boundary/schemas/GameSnapshot";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type LobbyDoc, DEFAULT_SETTINGS } from "../../src/firebase/lobby";
import { type Team, RosterName } from "../../src/types/Team";
import { InjuryType, PlayerStatus } from "../../src/types/Player";
import { CasualtyOperation } from "../../src/game/operations/CasualtyOperation";
import { InjuryResult } from "../../src/game/controllers/InjuryController";

const seat = (uid: string, team: Team) => ({
  uid,
  displayName: uid,
  team,
  ready: true,
});

const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

const cloud = vi.hoisted(() => {
  const writes: { snapshot: unknown; resume: unknown }[] = [];
  return { writes };
});
vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/firestore")>()),
  doc: (_db: unknown, _path: string, id: string) => id,
  serverTimestamp: () => "server-time",
  runTransaction: (
    _db: unknown,
    work: (transaction: {
      get: (ref: string) => Promise<{ data: () => object }>;
      update: (
        ref: string,
        data: { snapshot: unknown; resume: unknown }
      ) => void;
    }) => Promise<void>
  ) =>
    work({
      get: () => Promise.resolve({ data: () => ({}) }),
      update: (_ref, data) => {
        cloud.writes.push(data);
      },
    }),
}));
vi.stubEnv("VITE_FIREBASE_API_KEY", "test-api-key");
vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "test.example.com");
vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "test-project");
vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
import { type Scenario } from "../../src/types/Scenario";

const midMatch: Scenario = {
  id: "online-host-resume",
  name: "Online host resume",
  description: "",
  setup: {
    team1Placements: [{ playerIndex: 0, x: 10, y: 5 }],
    team2Placements: [{ playerIndex: 0, x: 15, y: 5 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 10, y: 5 },
  },
};

beforeEach(() => {
  cloud.writes.length = 0;
});

afterEach(() => {
  ServiceContainer.reset();
});

describe("online host resume", () => {
  it("restores and persists a complete raised player beyond the original lobby roster", async () => {
    const scenario: Scenario = {
      ...midMatch,
      setup: {
        ...midMatch.setup,
        team1Roster: RosterName.TOMB_KINGS,
        team2Roster: RosterName.HUMAN,
      },
    };
    const before = new HeadlessGame({ scenario, seed: 1 });
    const [team1, team2] = before.ctx.teams;
    const originalTeams = structuredClone([team1, team2]);
    before.ctx.gameService.flowManager.add(
      new CasualtyOperation(
        fixtureValue(team2.players[0]).id,
        InjuryResult.DEAD
      )
    );
    await before.ctx.gameService.flowManager.whenIdle();
    const raised = fixtureValue(team1.players.at(-1));
    expect(raised.positionName).toBe("Skeleton Lineman");
    raised.status = PlayerStatus.INJURED;
    raised.injuries.push(InjuryType.MISS_NEXT_GAME);
    const lobby: LobbyDoc = {
      code: "RAISED",
      hostUid: "host-uid",
      guestUid: "guest-uid",
      status: "active",
      settings: { ...DEFAULT_SETTINGS },
      snapshot: before.snapshot(),
      resume: {
        rng: before.ctx.rng.captureState(),
        matchStats: before.ctx.matchStats.captureState(),
        applied: 4,
        teams: structuredClone([team1, team2]),
      },
      players: {
        "host-uid": {
          uid: "host-uid",
          displayName: "Host",
          team: fixtureValue(originalTeams[0]),
          ready: true,
        },
        "guest-uid": {
          uid: "guest-uid",
          displayName: "Guest",
          team: fixtureValue(originalTeams[1]),
          ready: true,
        },
      },
      createdAt: null,
    };
    const [hostEnd] = createInMemoryTransportPair();
    const match = createOnlineMatch({
      lobby,
      user: {
        uid: "host-uid",
        displayName: "Host",
        email: null,
        emailVerified: false,
        photoURL: null,
      },
      eventBus: new EventBus(),
      transport: hostEnd,
      seed: 1,
    });
    try {
      expect(match.teams[0].players.find((p) => p.id === raised.id)).toEqual(
        {
          ...raised,
          conditions: [],
        }
      );
      match.saveState();
      await vi.waitFor(() => {
        expect(cloud.writes).toHaveLength(1);
      });
      const saved = matchResumeSchema.parse(
        fixtureValue(cloud.writes[0]).resume
      );
      expect(
        saved.teams?.[0].players.find((p) => p.id === raised.id)
      ).toEqual({ ...raised, conditions: [] });
    } finally {
      match.close();
    }
  });
  it("a reloaded coach carries on with the saved dice, match stats and turn counts", () => {
    const before = new HeadlessGame({ scenario: midMatch, seed: 11 });
    const [team1, team2] = before.ctx.teams;
    before.ctx.rng.rollMultipleDice(5, 6);
    before.ctx.matchStats.assignAwardedTouchdown(
      fixtureValue(team1.players[0]).id
    );
    const snapshot = {
      ...before.snapshot(),
      turnManager: {
        turnCounts: { [team1.id]: 3, [team2.id]: 2 },
        driveKickingTeamId: team2.id,
        firstHalfKickingTeamId: team2.id,
        turnoverInProgress: false,
      },
    };
    const resume = {
      rng: before.ctx.rng.captureState(),
      matchStats: before.ctx.matchStats.captureState(),
      applied: 40,
    };
    const nextRolls = before.ctx.rng.rollMultipleDice(4, 6);

    const lobby: LobbyDoc = {
      code: "RESUME",
      hostUid: "host-uid",
      guestUid: "guest-uid",
      status: "active",
      settings: { ...DEFAULT_SETTINGS },
      snapshot,
      resume,
      players: {
        "host-uid": {
          uid: "host-uid",
          displayName: "Host",
          team: team1,
          ready: true,
        },
        "guest-uid": {
          uid: "guest-uid",
          displayName: "Guest",
          team: team2,
          ready: true,
        },
      },
      createdAt: null,
    };
    const [hostEnd] = createInMemoryTransportPair();
    const match = createOnlineMatch({
      lobby,
      user: {
        uid: "host-uid",
        displayName: "Host",
        email: null,
        emailVerified: false,
        photoURL: null,
      },
      eventBus: new EventBus(),
      transport: hostEnd,
      seed: 11,
    });

    const container = ServiceContainer.getInstance();
    expect(container.rngService.rollMultipleDice(4, 6)).toEqual(nextRolls);
    expect(container.matchStats.captureState()).toEqual(resume.matchStats);
    expect(container.gameService.getTurnNumber(team1.id)).toBe(3);
    expect(container.gameService.getTurnNumber(team2.id)).toBe(2);
    match.close();
  });

  it("the coach who ends their turn saves the match, so a reload loses at most one turn", async () => {
    const game = new HeadlessGame({ scenario: midMatch, seed: 5 });
    const [team1, team2] = game.ctx.teams;
    const lobby: LobbyDoc = {
      code: "TURNS",
      hostUid: "host-uid",
      guestUid: "guest-uid",
      status: "active",
      settings: { ...DEFAULT_SETTINGS },
      snapshot: game.snapshot(),
      players: {
        "host-uid": {
          uid: "host-uid",
          displayName: "Host",
          team: team1,
          ready: true,
        },
        "guest-uid": {
          uid: "guest-uid",
          displayName: "Guest",
          team: team2,
          ready: true,
        },
      },
      createdAt: null,
    };
    const [hostEnd] = createInMemoryTransportPair();
    const match = createOnlineMatch({
      lobby,
      user: {
        uid: "host-uid",
        displayName: "Host",
        email: null,
        emailVerified: false,
        photoURL: null,
      },
      eventBus: new EventBus(),
      transport: hostEnd,
      seed: 5,
    });
    const gameService = ServiceContainer.getInstance().gameService;

    gameService.endTurn();

    await vi.waitFor(() => {
      expect(cloud.writes).toHaveLength(1);
    });
    match.close();
  });

  it("saving while Block dice wait keeps the Block to be thrown again", async () => {
    const scenario: Scenario = {
      ...midMatch,
      setup: {
        ...midMatch.setup,
        team2Placements: [{ playerIndex: 0, x: 11, y: 5 }],
      },
    };
    const game = new HeadlessGame({ scenario, seed: 5 });
    const [team1, team2] = game.ctx.teams;
    const [hostEnd] = createInMemoryTransportPair();
    const options = {
      lobby: {
        code: "BLOCK",
        hostUid: "host-uid",
        guestUid: "guest-uid",
        status: "active" as const,
        settings: { ...DEFAULT_SETTINGS },
        snapshot: game.snapshot(),
        players: {
          "host-uid": seat("host-uid", team1),
          "guest-uid": seat("guest-uid", team2),
        },
        createdAt: null,
      },
      user: {
        uid: "host-uid",
        displayName: "Host",
        email: null,
        emailVerified: false,
        photoURL: null,
      },
      eventBus: new EventBus(),
      transport: hostEnd,
      seed: 5,
    };
    const match = createOnlineMatch(options);
    const { gameService } = ServiceContainer.getInstance();
    const attackerId = fixtureValue(team1.players[0]).id;
    gameService.declareAction({ playerId: attackerId, action: "blitz" });
    await settled();
    await gameService.rollBlockDice({
      attackerId,
      defenderId: fixtureValue(team2.players[0]).id,
      numDice: 1,
      isAttackerChoice: true,
    });
    await settled();
    expect(gameService.getState().activePlayer?.blitzBlockUsed).toBe(true);
    cloud.writes.length = 0;
    match.saveState();
    await vi.waitFor(() => {
      expect(cloud.writes).toHaveLength(1);
    });
    expect(
      gameSnapshotSchema.parse(fixtureValue(cloud.writes[0]).snapshot)
        .activePlayer?.blitzBlockUsed
    ).toBeUndefined();
    const before = structuredClone(match.pendingDecision());
    const countedOnce = structuredClone(
      ServiceContainer.getInstance().matchStats.captureState()
    );
    match.close();
    ServiceContainer.reset();

    const saved = fixtureValue(cloud.writes[0]);
    const resumedBus = new EventBus();
    const resumed = createOnlineMatch({
      ...options,
      lobby: {
        ...options.lobby,
        snapshot: gameSnapshotSchema.parse(saved.snapshot),
        resume: matchResumeSchema.parse(saved.resume),
      },
      eventBus: resumedBus,
    });
    const { matchStats, gameService: engine } = ServiceContainer.getInstance();
    await settled();
    expect(before?.type).toBe("block-dice");
    expect(resumed.pendingDecision()).toEqual(before);
    const shown: string[] = [];
    resumedBus.on(GameEventNames.BlockDiceRolled, (roll) => {
      shown.push(roll.attackerId);
    });
    resumedBus.emit(GameEventNames.GameStateRestored, engine.getState());
    expect(shown).toEqual([attackerId]);
    expect(matchStats.captureState()).toEqual(countedOnce);

    const push = {
      type: "push-direction" as const,
      attackerId,
      defenderId: "team2-player-1",
      resultType: "push",
      options: [{ x: 12, y: 5 }],
    };
    const offered: unknown[] = [];
    resumedBus.on(GameEventNames.UI_SelectPushDirection, (offer) => {
      offered.push(offer.validDirections);
    });
    reopenBlockChoice(push, engine, resumedBus);
    expect(offered).toEqual([push.options]);
    resumed.close();
  });
});
