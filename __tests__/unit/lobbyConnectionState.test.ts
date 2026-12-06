import { describe, it, expect } from "vitest";
import {
  describeOpponentConnection,
  type LobbyDoc,
  OPPONENT_ABANDON_MS,
  OPPONENT_DISCONNECT_MS,
} from "../../src/firebase/lobby";

const lobbyWith = (lastSeen: number | undefined): LobbyDoc =>
  ({
    players: { opponent: { uid: "opponent", lastSeen } },
  }) as unknown as LobbyDoc;

const NOW = 1_000_000;

describe("describeOpponentConnection", () => {
  it.each([
    { case: "a recent heartbeat is online", lastSeen: NOW - 1000, state: "online" },
    { case: "a stale heartbeat past the disconnect grace is reconnecting", lastSeen: NOW - OPPONENT_DISCONNECT_MS - 1, state: "reconnecting" },
    { case: "a stale heartbeat past the abandon grace is abandonable", lastSeen: NOW - OPPONENT_ABANDON_MS - 1, state: "abandonable" },
    { case: "no heartbeat yet is online, not a false drop", lastSeen: undefined, state: "online" },
  ])("$case", ({ lastSeen, state }) => {
    expect(describeOpponentConnection(lobbyWith(lastSeen), "opponent", NOW)).toBe(state);
  });
});
