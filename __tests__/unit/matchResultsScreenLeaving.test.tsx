import { fixtureValue } from "../../src/testing/fixtureValue";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { GameEventNames } from "../../src/types/events";
import { MatchResultsScreen } from "../../src/ui/components/hud/MatchResultsScreen";
import { MatchExitContext } from "../../src/ui/components/hud/matchExit";
import {
  type OnlineMatch,
  setActiveOnlineMatch,
} from "../../src/network/OnlineMatch";
import { setMatchSaveRepository } from "../../src/game/persistence/MatchSaveRepository";
import {
  loadTeams,
  saveTeams,
  setTeamRepository,
} from "../../src/game/managers/TeamManager";
import { resultsHarness, setup } from "./matchResultsScreenHarness";
import {
  activateBothTeams,
  pressLabeled,
  rollEveryMvp,
} from "../utils/matchResultsActions";
import { registerFirebaseEnv } from "../utils/firebase-env";

const firebase = vi.hoisted(() => ({
  signedIn: {
    uid: "coach-uid",
    displayName: null,
    email: null,
    emailVerified: false,
    photoURL: null,
  },
  setDoc: vi.fn<(...args: [ref: { path: string }, data: unknown, options: unknown]) => Promise<void>>(
    () => Promise.resolve()
  ),
}));
vi.mock("firebase/auth", async (load) => ({
  ...(await load<object>()),
  onAuthStateChanged: (_auth: unknown, listener: (user: unknown) => void) => {
    listener(firebase.signedIn);
    return () => undefined;
  },
}));
vi.mock("firebase/firestore", async (load) => ({
  ...(await load<object>()),
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  setDoc: firebase.setDoc,
}));

registerFirebaseEnv();

function failingWhen(failing: { current: boolean }) {
  return (): Promise<void> =>
    failing.current ? Promise.reject(new Error("Cloud offline")) : Promise.resolve();
}

function playedGamesOf(id: string) {
  return fixtureValue(loadTeams().find((team) => team.id === id)).playedGames;
}

describe("MatchResultsScreen", () => {
  const h = resultsHarness();

  it("clears the save when a match against the computer ends", async () => {
    setup(false);
    const clear = vi.fn<(...args: []) => undefined>();
    setMatchSaveRepository({
      read: () => null,
      write: () => {},
      clear,
      describe: () => null,
    });
    setActiveOnlineMatch({
      kind: "computer",
      myTeamId: "team-1",
      mayAct: () => true,
    } as unknown as OnlineMatch);
    try {
      await h.render();
      await pressLabeled(h.container, "Continue to Main Menu");
      expect(clear).toHaveBeenCalledTimes(1);
    } finally {
      setActiveOnlineMatch(null);
      setMatchSaveRepository(null);
    }
  });

  it("hands a career match back to the career and keeps the coach's own match save", async () => {
    const { state } = setup(false);
    state.score = { "team-1": 2, "team-2": 1 };
    const clear = vi.fn<(...args: []) => undefined>();
    setMatchSaveRepository({ read: () => null, write: () => undefined, clear, describe: () => null });
    const leave = vi.fn<(match: { teams: { name: string }[]; score: Record<string, number> }) => void>();
    try {
      act(() => {
        h.root.render(
          <MemoryRouter initialEntries={["/career"]}>
            <MatchExitContext.Provider value={{ label: "Back to the club", leave }}>
              <Routes><Route path="/career" element={<MatchResultsScreen visible />} /></Routes>
            </MatchExitContext.Provider>
          </MemoryRouter>
        );
      });
      await pressLabeled(h.container, "Back to the club");
      expect(leave.mock.calls.map(([match]) => [match.teams.map(t => t.name), match.score])).toEqual([
        [["Reikland Reavers", "Bad Badgers"], { "team-1": 2, "team-2": 1 }],
      ]);
      expect(clear).not.toHaveBeenCalled();
    } finally {
      setMatchSaveRepository(null);
    }
  });

  it("drops the home screen's link to an online match once the coach leaves full time, and keeps their saved match", async () => {
    setup(false);
    firebase.setDoc.mockClear();
    const clear = vi.fn<(...args: []) => undefined>();
    setMatchSaveRepository({ read: () => null, write: () => undefined, clear, describe: () => null });
    setActiveOnlineMatch({
      kind: "online",
      code: "ABCD",
      myTeamId: "team-1",
      mayAct: () => true,
    } as unknown as OnlineMatch);
    try {
      await h.render();
      expect(firebase.setDoc).not.toHaveBeenCalled();
      await pressLabeled(h.container, "Continue to Main Menu");
      expect(firebase.setDoc).toHaveBeenCalledWith(
        { path: "users/coach-uid" },
        { activeMatchCode: null },
        { merge: true }
      );
      expect(clear).not.toHaveBeenCalled();
    } finally {
      setActiveOnlineMatch(null);
      setMatchSaveRepository(null);
    }
  });

  it("records a game once, even when the page reloads before the coach leaves again", async () => {
    const { team1, team2 } = setup(false);
    saveTeams([structuredClone(team1), structuredClone(team2)]);
    const leaveFullTime = async () => {
      await h.render();
      await pressLabeled(h.container, "Continue to Main Menu");
    };
    await leaveFullTime();

    await act(async () => {
      h.root.unmount();
    });
    h.root = createRoot(h.container);
    await leaveFullTime();

    expect(
      fixtureValue(loadTeams().find((team) => team.id === "team-1")).playedGames
    ).toHaveLength(1);
  });

  it("adds the game to each team's played games when the coach leaves", async () => {
    const { state, team1, team2 } = setup(false);
    state.score["team-1"] = 2;
    state.score["team-2"] = 1;
    saveTeams([structuredClone(team1), structuredClone(team2)]);

    await h.render();
    await pressLabeled(h.container, "Continue to Main Menu");

    expect(playedGamesOf("team-1")).toMatchObject([
      {
        kind: "local",
        opponent: { name: "Bad Badgers" },
        score: { own: 2, opponent: 1 },
        outcome: "win",
      },
    ]);
    expect(playedGamesOf("team-2")).toMatchObject([
      { score: { own: 1, opponent: 2 }, outcome: "loss" },
    ]);
  });

  it("leaves full time while offline, with the played game still saving", async () => {
    const { team1, team2 } = setup(false);
    let cache = [structuredClone(team1), structuredClone(team2)];
    setTeamRepository({
      loadTeams: () => cache,

      saveTeams: (teams) => {
        cache = teams;
        return new Promise(() => {});
      },
      deleteTeam: () => {},
    });
    await act(async () => {
      h.root.render(
        <MemoryRouter initialEntries={["/play"]}>
          <Routes>
            <Route path="/play" element={<MatchResultsScreen visible />} />
            <Route path="/" element={<p>Main menu</p>} />
          </Routes>
        </MemoryRouter>
      );
    });
    await pressLabeled(h.container, "Continue to Main Menu");
    expect(h.container.textContent).toContain("Main menu");
  });

  it("keeps a player who died in the game in the team's played games", async () => {
    const { services, team1, team2 } = setup(false);
    const fallen = fixtureValue(team1.players[0]);
    services.eventBus.emit(GameEventNames.PlayerActivated, fallen.id);
    services.eventBus.emit(GameEventNames.Touchdown, {
      teamId: "team-1",
      score: 1,
      scorerId: fallen.id,
    });
    services.eventBus.emit(GameEventNames.PlayerCasualtyInflicted, {
      victimId: fallen.id,
      cause: "block",
      sppEligible: false,
    });

    const stored = structuredClone(team1);
    stored.players = stored.players.filter((p) => p.id !== fallen.id);
    saveTeams([stored, structuredClone(team2)]);

    await h.render();
    await pressLabeled(h.container, "Continue to Main Menu");

    const played = fixtureValue(fixtureValue(loadTeams().find(
      (team) => team.id === "team-1"
    )).playedGames);
    expect(fixtureValue(played[0]).players).toMatchObject([
      { playerId: fallen.id, touchdowns: 1, injured: true },
    ]);
  });

  it("keeps the played game when a later save of the team fails", async () => {
    const { services, state, team1, team2 } = setup(true);
    state.score["team-1"] = 1;
    activateBothTeams(services, team1, team2);
    let cache = [structuredClone(team1), structuredClone(team2)];
    const storage = { current: false };
    const saveOutcome = failingWhen(storage);
    setTeamRepository({
      loadTeams: () => cache,
      saveTeams: (teams) => {
        cache = teams;
        return saveOutcome();
      },
      deleteTeam: () => {},
    });
    await h.render();
    await rollEveryMvp(h.container);
    await pressLabeled(h.container, "Confirm and assign SPP");

    storage.current = true;
    await pressLabeled(h.container, "Continue to Main Menu");

    const played = (id: string) =>
      fixtureValue(fixtureValue(cache.find((team) => team.id === id)).playedGames);
    expect(played("team-1")).toHaveLength(1);
    expect(played("team-2")).toHaveLength(1);
  });
});
