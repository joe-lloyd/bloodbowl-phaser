import { fixtureValue } from "../../src/testing/fixtureValue";
import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { MatchResultsScreen } from "../../src/ui/components/hud/MatchResultsScreen";
import {
  type OnlineMatch,
  setActiveOnlineMatch,
} from "../../src/network/OnlineMatch";
import { setMatchSaveRepository } from "../../src/game/persistence/MatchSaveRepository";
import { loadTeams, saveTeams } from "../../src/game/managers/TeamManager";
import { resultsHarness, setup } from "./matchResultsScreenHarness";
import { InjuryType } from "../../src/types/Player";
import { GameEventNames } from "../../src/types/events";
import {
  activateBothTeams,
  buttonLabeled,
  buttonsLabeled,
  pressButton,
  pressLabeled,
  rollEveryMvp,
} from "../utils/matchResultsActions";

function failingStorageWrites(): void {
  const real = localStorage;
  const full: Storage = {
    length: real.length,
    clear: () => {
      real.clear();
    },
    getItem: (key) => real.getItem(key),
    key: (index) => real.key(index),
    removeItem: (key) => {
      real.removeItem(key);
    },
    setItem: () => {
      throw new Error("Storage full");
    },
  };
  vi.stubGlobal("localStorage", full);
}

function computerCommands(
  services: ReturnType<typeof setup>["services"],
  refusal: { current: boolean }
) {
  return vi.fn<(...args: [command: { teamId: string; nominatedPlayerIds: string[] }]) => Promise<{ ok: boolean; reason?: string; events: never[] }>>(async (command) => {
    if (refusal.current) return { ok: false, reason: "engine busy", events: [] };
    services.matchStats.awardMvp(command.teamId, command.nominatedPlayerIds, 1);
    return { ok: true, events: [] };
  });
}

async function confirmSppAndSettle(container: HTMLElement): Promise<void> {
  await rollEveryMvp(container);
  await pressLabeled(container, "Confirm and assign SPP");
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

function sppOf(id: string): number {
  return fixtureValue(loadTeams().find((team) => team.id === id)).players.reduce(
    (sum, player) => sum + player.spp,
    0
  );
}

describe("MatchResultsScreen", () => {
  const h = resultsHarness();

  it("holds the exit until MVP/SPP is confirmed for a progression-eligible match", async () => {
    const { services, state, team1, team2 } = setup(true);
    state.score["team-1"] = 1;
    state.score["team-2"] = 0;
    activateBothTeams(services, team1, team2);

    await h.render();
    expect(buttonsLabeled(h.container, "Continue to Main Menu")).toHaveLength(0);
    expect(buttonLabeled(h.container, "Confirm and assign SPP").disabled).toBe(true);

    const rollButtons = buttonsLabeled(h.container, "Roll MVP D6");
    expect(rollButtons).toHaveLength(2);
    await rollEveryMvp(h.container);

    expect(buttonLabeled(h.container, "Confirm and assign SPP").disabled).toBe(false);
    await pressLabeled(h.container, "Confirm and assign SPP");
    expect(buttonLabeled(h.container, "Continue to Main Menu").disabled).toBe(false);
  });

  it("confirms SPP after a concession by a team that never took the field", async () => {
    const { services, state, team2 } = setup(true);
    state.result = { reason: "concession", concedingTeamId: "team-1" };
    services.eventBus.emit(GameEventNames.PlayerActivated, fixtureValue(team2.players[0]).id);

    await h.render();
    expect(buttonsLabeled(h.container, "Roll MVP D6")).toHaveLength(1);
    await rollEveryMvp(h.container);
    await pressLabeled(h.container, "Confirm and assign SPP");
    expect(buttonLabeled(h.container, "Continue to Main Menu").disabled).toBe(false);
  });

  it("lets a club keep the SPP from a friendly the coach chose to count", async () => {
    localStorage.clear();
    const { services, team1, team2 } = setup(true);
    team1.club = {};
    team1.advancementMode = "advanced-league";
    team2.advancementMode = "advanced-league";
    await saveTeams([team1, team2]);
    activateBothTeams(services, team1, team2);

    await h.render();
    await rollEveryMvp(h.container);
    await pressLabeled(h.container, "Confirm and assign SPP");

    expect(sppOf("team-1")).toBe(4);
    expect(sppOf("team-2")).toBe(4);
  });

  it("does not keep a player who joined during a counted friendly", async () => {
    localStorage.clear();
    const { services, team1, team2 } = setup(true);
    team1.club = {};
    team1.advancementMode = "advanced-league";
    await saveTeams([team1, team2]);
    const starters = team1.players.map((player) => player.id);
    team1.players.push({
      ...fixtureValue(team1.players[0]),
      id: "plague-ridden-rotter",
      number: 12,
    });
    activateBothTeams(services, team1, team2);

    await h.render();
    await confirmSppAndSettle(h.container);

    const saved = fixtureValue(loadTeams().find((team) => team.id === team1.id));
    expect(saved.players.map((player) => player.id)).toEqual(starters);
  });

  it("keeps confirmed SPP and the match save when storage fails, then retries without another award", async () => {
    localStorage.clear();
    const { services, state, team1, team2 } = setup(true);
    team1.advancementMode = "advanced-league";
    team2.advancementMode = "advanced-league";
    state.paysWinnings = true;
    saveTeams([team1, team2]);
    activateBothTeams(services, team1, team2);
    const clear = vi.fn<(...args: []) => undefined>();
    setMatchSaveRepository({
      read: () => null,
      write: () => {},
      clear,
      describe: () => null,
    });
    await act(async () => {
      h.root.render(
        <MemoryRouter initialEntries={["/play"]}>
          <Routes>
            <Route
              path="/play"
              element={
                <MatchResultsScreen visible leaveTo="/leagues/season-1" />
              }
            />
            <Route
              path="/build-team/:teamId"
              element={<p>Team management</p>}
            />
          </Routes>
        </MemoryRouter>
      );
    });
    await rollEveryMvp(h.container);
    failingStorageWrites();
    await pressLabeled(h.container, "Confirm and assign SPP");
    expect(h.container.textContent).toContain("Full Time");
    expect(h.container.textContent).toContain("Storage full");
    expect(clear).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    await pressLabeled(h.container, "Retry saving team");
    expect(h.container.textContent).toBe("Team management");
    expect(loadTeams().map((team) => fixtureValue(team.players[0]).spp)).toEqual([4, 4]);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: "a friendly forgets", competition: false, kept: [] },
    { name: "a tournament game keeps", competition: true, kept: [InjuryType.MISS_NEXT_GAME] },
  ])(
    "$name the injuries a league team suffered",
    async ({ competition, kept }) => {
      localStorage.clear();
      const { services, state, team1, team2 } = setup(true);
      team1.advancementMode = "advanced-league";
      team2.advancementMode = "advanced-league";
      state.competition = competition;
      await saveTeams([team1, team2]);
      fixtureValue(team1.players[0]).injuries.push(InjuryType.MISS_NEXT_GAME);
      activateBothTeams(services, team1, team2);
      await h.render();
      await confirmSppAndSettle(h.container);
      const saved = loadTeams().find((team) => team.id === team1.id);
      expect(fixtureValue(saved?.players[0]).injuries).toEqual(kept);
    }
  );

  it("lets the coach roll the computer's MVP when it did not roll by itself", async () => {
    const { services, state, team1, team2 } = setup(true);
    state.score["team-1"] = 1;
    state.score["team-2"] = 0;
    activateBothTeams(services, team1, team2);
    const refusal = { current: true };
    const runProgressionCommand = computerCommands(services, refusal);
    setActiveOnlineMatch({
      kind: "computer",
      myTeamId: "team-1",
      mayAct: () => true,
      runProgressionCommand,
    } as unknown as OnlineMatch);
    try {
      await h.render();
      expect(h.container.textContent).toContain("engine busy");
      const rolls = buttonsLabeled(h.container, "Roll MVP D6");

      expect(rolls).toHaveLength(2);
      refusal.current = false;
      for (const roll of rolls) await pressButton(roll);
      expect(buttonLabeled(h.container, "Confirm and assign SPP").disabled).toBe(false);
    } finally {
      setActiveOnlineMatch(null);
    }
  });
});
