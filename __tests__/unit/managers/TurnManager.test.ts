import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { TurnManager } from "../../../src/game/managers/TurnManager";
import {
  type GameState,
  GamePhase,
  SubPhase,
} from "../../../src/types/GameState";
import { type Team } from "../../../src/types/Team";
import { GameEventNames } from "../../../src/types/events";
import { createInitialState } from "../../../src/services/gameService/matchStart";
import { busWith, teamWith } from "../controllers/controllerFixtures";
import { seatTeams } from "../../../src/game/seating";
import { activeLayout } from "../../../src/game/variants/activeMatch";
import { PITCH_LAYOUTS } from "../../../src/game/variants/pitchLayouts";

const noop = () => {};

const seats = ["north", "east", "south", "west"];

function playOrder(manager: TurnManager, state: GameState, turns: number) {
  const order = [state.activeTeamId];
  for (let turn = 1; turn < turns; turn++) {
    manager.endTurn();
    order.push(state.activeTeamId);
  }
  return order;
}

function heldAutoEnd() {
  const timer: { fire: () => void } = { fire: noop };
  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      if (ms === 500) timer.fire = resolve;
    });
  return {
    wait,
    fire: () => {
      timer.fire();
    },
  };
}

describe("TurnManager", () => {
  let manager: TurnManager;
  let mockEventBus: ReturnType<typeof busWith>;
  let mockState: GameState;
  let mockTeam1: Team;
  let mockTeam2: Team;
  let mockCallbacks: {
    onPhaseChanged: Mock<(...args: [phase: GamePhase, subPhase?: SubPhase]) => void>;
    halfOver: Mock<(...args: []) => undefined>;
    whenSettled: () => Promise<boolean>;
  };

  beforeEach(() => {
    mockEventBus = busWith();

    mockTeam1 = teamWith({ id: "team1", players: [] });
    mockTeam2 = teamWith({ id: "team2", players: [] });

    mockState = createInitialState({
      teams: [mockTeam1, mockTeam2],
      startingPhase: GamePhase.SETUP,
    });

    mockCallbacks = {
      onPhaseChanged: vi.fn<(...args: [phase: GamePhase, subPhase?: SubPhase]) => void>(),
      halfOver: vi.fn<(...args: []) => undefined>(),
      whenSettled: () => Promise.resolve(true),
    };

    manager = new TurnManager(
      mockEventBus,
      mockState,
      seatTeams([mockTeam1, mockTeam2], activeLayout()),
      mockCallbacks
    );
  });

  function fourSeatTurns() {
    const teams = seats.map((id) => teamWith({ id, name: id, players: [] }));
    mockState = createInitialState({ teams, startingPhase: GamePhase.SETUP });
    const four = new TurnManager(
      mockEventBus,
      mockState,
      seatTeams(teams, PITCH_LAYOUTS.deathbowl),
      mockCallbacks
    );
    return { four, state: mockState };
  }

  it("should set phase to PLAY", () => {
    manager.startGame("team1");

    expect(mockState.phase).toBe(GamePhase.PLAY);
  });

  it.each([
    { kicking: "team1", active: "team2" },
    { kicking: "team2", active: "team1" },
  ])(
    "should make the team that did not kick active, when $kicking kicks",
    ({ kicking, active }) => {
      manager.startGame(kicking);

      expect(mockState.activeTeamId).toBe(active);
    }
  );

  it("should set active team", () => {
    manager.startTurn("team1");

    expect(mockState.activeTeamId).toBe("team1");
  });

  it("should increment turn counter", () => {
    manager.startTurn("team1");
    expect(manager.getTurnNumber("team1")).toBe(1);

    manager.startTurn("team1");
    expect(manager.getTurnNumber("team1")).toBe(2);
  });

  it("should reset turn state", () => {
    manager.startTurn("team1");

    expect(mockState.turn.spend.blitzed).toHaveLength(0);
    expect(mockState.turn.spend.passes).toBe(0);
    expect(mockState.turn.spend.fouled).toHaveLength(0);
    expect(mockState.turn.activatedPlayerIds.size).toBe(0);
  });

  it.each([
    { starting: "team1", subPhase: SubPhase.TURN_KICKING },
    { starting: "team2", subPhase: SubPhase.TURN_RECEIVING },
  ])(
    "should set sub-phase $subPhase when $starting starts the turn",
    ({ starting, subPhase }) => {
      manager.setDriveKickingTeam("team1");
      manager.startTurn(starting);

      expect(mockState.subPhase).toBe(subPhase);
    }
  );

  it("should switch to other team", () => {
    mockState.activeTeamId = "team1";

    manager.endTurn();

    expect(mockState.activeTeamId).toBe("team2");
  });

  it("hands the half to the match flow after 6 turns per team", () => {
    for (let i = 0; i < 6; i++) {
      manager.startTurn("team1");
      manager.startTurn("team2");
    }

    manager.endTurn();

    expect(mockCallbacks.halfOver).toHaveBeenCalledTimes(1);
    expect(mockState.activeTeamId).toBe("team2");
  });

  it("does not hand the half over while a team has turns left", () => {
    manager.startTurn("team1");

    manager.endTurn();

    expect(mockCallbacks.halfOver).not.toHaveBeenCalled();
    expect(mockState.activeTeamId).toBe("team2");
  });

  it("turns clockwise from the given seat by default", () => {
    const { four, state } = fourSeatTurns();
    four.startTurn("south");

    expect(playOrder(four, state, 5)).toEqual(["south", "west", "north", "east", "south"]);
  });

  it("turns anticlockwise from the given seat after beginHalf with -1", () => {
    const { four, state } = fourSeatTurns();
    four.beginHalf("south", -1);

    expect(playOrder(four, state, 5)).toEqual(["south", "east", "north", "west", "south"]);
    expect(four.captureState().rotation).toBe(-1);
  });

  it("skips a seat that has used every turn of the half", () => {
    const { four, state } = fourSeatTurns();
    for (let turn = 0; turn < 6; turn++) four.skipNextTurn("north");
    four.beginHalf("east", -1);

    expect(playOrder(four, state, 4)).toEqual(["east", "west", "south", "east"]);
    expect(mockCallbacks.halfOver).not.toHaveBeenCalled();
  });

  it("hands the half over once every seat is spent", () => {
    const { four } = fourSeatTurns();
    for (const id of seats) {
      for (let turn = 0; turn < 6; turn++) four.skipNextTurn(id);
    }
    four.startTurn("west");

    four.endTurn();

    expect(mockCallbacks.halfOver).toHaveBeenCalledTimes(1);
  });

  it("keeps the rotation through a save and leaves it off when clockwise", () => {
    const { four, state } = fourSeatTurns();
    expect(four.captureState()).not.toHaveProperty("rotation");
    four.beginHalf("north", -1);
    const restored = new TurnManager(
      mockEventBus,
      state,
      seatTeams(
        seats.map((id) => teamWith({ id, players: [] })),
        PITCH_LAYOUTS.deathbowl
      ),
      mockCallbacks
    );
    restored.restoreState(four.captureState());

    restored.endTurn();

    expect(state.activeTeamId).toBe("west");
  });

  it("should mark player as activated", () => {
    mockState.phase = GamePhase.PLAY;
    mockState.turn.activatedPlayerIds = new Set();

    manager.finishActivation("p1");

    expect(mockState.turn.activatedPlayerIds.has("p1")).toBe(true);
  });

  it("ends the turn after the activation when the turn says so", async () => {
    manager.startTurn("team1");
    mockState.turn.endsAfterActivation = true;

    manager.finishActivation("p1");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockState.activeTeamId).toBe("team2");
    expect(mockState.turn).not.toHaveProperty("endsAfterActivation");
  });

  it("leaves the turn running after the activation by default", () => {
    manager.startTurn("team1");

    manager.finishActivation("p1");

    expect(mockState.activeTeamId).toBe("team1");
  });

  it("should not activate same player twice", () => {
    mockState.phase = GamePhase.PLAY;
    mockState.turn.activatedPlayerIds = new Set();
    const activated: unknown[] = [];
    mockEventBus.on(GameEventNames.PlayerActivated, (id) => {
      activated.push(id);
    });

    manager.finishActivation("p1");
    manager.finishActivation("p1");

    expect(activated).toEqual(["p1"]);
  });

  it("does not end the next team's turn when the coach presses End Turn first", async () => {
    const autoEnd = heldAutoEnd();
    const manual = new TurnManager(
      mockEventBus,
      mockState,
      seatTeams([mockTeam1, mockTeam2], activeLayout()),
      mockCallbacks,
      autoEnd.wait
    );
    manual.startGame("team1");

    manual.finishActivation("p1");

    manual.endTurn();
    expect(mockState.activeTeamId).toBe("team1");

    autoEnd.fire();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockState.activeTeamId).toBe("team1");
  });

  it("emits Turnover and hands back the banner for later", () => {
    mockState.activeTeamId = "team1";
    const turnovers: string[] = [];
    const shown: string[] = [];
    mockEventBus.on(GameEventNames.Turnover, (data) => {
      turnovers.push(data.teamId);
    });
    mockEventBus.on(GameEventNames.UI_Turnover, () => {
      shown.push("banner");
    });

    expect(manager.checkTurnover("Failed Dodge")).toEqual(
      expect.objectContaining({ teamId: "team1", reason: "Failed Dodge" })
    );
    expect(turnovers).toEqual(["team1"]);
    expect(shown).toEqual([]);
  });

  it("should track turns per team independently", () => {
    manager.startTurn("team1");
    manager.startTurn("team2");
    manager.startTurn("team1");

    expect(manager.getTurnNumber("team1")).toBe(2);
    expect(manager.getTurnNumber("team2")).toBe(1);
  });

  it("should reset turn counters", () => {
    manager.startTurn("team1");
    manager.startTurn("team2");

    manager.reset();

    expect(manager.getTurnNumber("team1")).toBe(0);
    expect(manager.getTurnNumber("team2")).toBe(0);
  });

  it("should reset kicking team on reset", () => {
    manager.setDriveKickingTeam("team1");
    manager.reset();

    expect(manager.getDriveKickingTeamId()).toBeNull();
  });
});
