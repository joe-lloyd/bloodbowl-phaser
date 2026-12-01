import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  updateSettings: vi.fn(() => Promise.resolve()),
}));

vi.mock("../../src/firebase/lobby", () => ({
  getActiveMatchCode: vi.fn(),
  fetchLobby: () =>
    Promise.resolve({
      code: "OLDGUT",
      hostUid: "me",
      guestUid: null,
      status: "lobby",
      players: {},
      settings: {
        turnSeconds: 90,
        timeoutBankMs: 0,
        progressionEnabled: true,
        gameType: "gutter-bowl",
        venue: "gutter-sewer",
      },
    }),
  leaveGuestSeat: vi.fn(),
  setLobbyListed: vi.fn(),
  updateSettings: store.updateSettings,
}));

import { setLobbyPitch } from "../../src/ui/components/pages/lobbyChoices";

describe("hosting on the pitch picked in team select", () => {
  beforeEach(() => {
    store.updateSettings.mockClear();
  });

  it("moves a reused Gutter Bowl lobby to Beach Bowl and drops the sewer", async () => {
    await setLobbyPitch("OLDGUT", { gameType: "beach-bowl" });
    expect(store.updateSettings).toHaveBeenCalledWith("OLDGUT", {
      turnSeconds: 90,
      timeoutBankMs: 0,
      progressionEnabled: true,
      gameType: "beach-bowl",
    });
  });

  it("keeps the venue the host chose", async () => {
    await setLobbyPitch("OLDGUT", {
      gameType: "gutter-bowl",
      venue: "gutter-street",
    });
    expect(store.updateSettings).toHaveBeenCalledWith("OLDGUT", {
      turnSeconds: 90,
      timeoutBankMs: 0,
      progressionEnabled: true,
      gameType: "gutter-bowl",
      venue: "gutter-street",
    });
  });
});
