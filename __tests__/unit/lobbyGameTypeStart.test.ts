import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RosterName, type Team, createTeam } from "../../src/types/Team";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { hirePlayer, purchase } from "../../src/game/rules/teamPricing";
import { chooseFirstLinemanAsVeteran } from "../../src/game/rules/veteran";
import type { GameType } from "../../src/game/variants/gameTypes";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";

const { stored, update } = vi.hoisted(() => {
  const stored: { lobby: unknown; teams: Record<string, unknown> } = {
    lobby: null,
    teams: {},
  };
  const update = vi.fn<[ref: { path: string }, data: unknown], undefined>();
  return { stored, update };
});

vi.mock("firebase/firestore", async (load) => ({
  ...(await load<object>()),
  doc: vi.fn<[db: unknown, ...path: string[]], { path: string }>(
    (_db, ...path) => ({ path: path.join("/") })
  ),
  runTransaction: vi.fn<
    [db: unknown, work: (tx: unknown) => Promise<unknown>],
    Promise<unknown>
  >((_db, work) =>
    work({
      get: ({ path }: { path: string }) => {
        const data = path.startsWith("games/")
          ? stored.lobby
          : (stored.teams[path] ?? null);
        return Promise.resolve({
          exists: () => data !== null,
          data: () => data,
        });
      },
      update,
    })
  ),
}));

import {
  DEFAULT_SETTINGS,
  type LobbyDoc,
  canStart,
  startLobbyMatch,
} from "../../src/firebase/lobby";

const amazon = getRosterByRosterName(RosterName.AMAZON);

function sevensTeam(id: string, withApothecary: boolean): Team {
  const team = createTeam(
    id,
    RosterName.AMAZON,
    { primary: 0, secondary: 0 },
    amazon.rerollCost,
    600_000
  );
  const eagle = amazon.playerTemplates.find(
    (template) => template.positionName === "Eagle Warrior"
  );
  if (!eagle) throw new Error("Amazon has no Eagle Warrior.");
  for (let i = 0; i < 7; i++) hirePlayer(team, eagle);
  chooseFirstLinemanAsVeteran(team);
  if (withApothecary) purchase(team, { type: "apothecary" });
  return team;
}

function readyLobby(gameType: GameType, host: Team, guest: Team): LobbyDoc {
  return {
    code: "ABC123",
    hostUid: "host",
    guestUid: "guest",
    status: "lobby",
    seedCommits: { host: "c1", guest: "c2" },
    seedReveals: { host: "r1", guest: "r2" },
    settings: { ...DEFAULT_SETTINGS, gameType },
    players: {
      host: { uid: "host", displayName: "Host", team: host, ready: true },
      guest: { uid: "guest", displayName: "Guest", team: guest, ready: true },
    },
    createdAt: null,
  };
}

beforeAll(() => {
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-key");
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "test.firebaseapp.com");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "test-project");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

beforeEach(() => {
  update.mockClear();
  stored.lobby = null;
  stored.teams = {};
});

describe("starting a lobby match on a game type", () => {
  it.each([
    { gameType: "sevens", homeApothecary: true, starts: true },
    { gameType: "street-bowl", homeApothecary: true, starts: false },
    { gameType: "street-bowl", homeApothecary: false, starts: true },
  ] as const)(
    "a $gameType lobby with the home Apothecary set to $homeApothecary starts: $starts",
    ({ gameType, homeApothecary, starts }) => {
      const lobby = readyLobby(
        gameType,
        sevensTeam("home", homeApothecary),
        sevensTeam("away", false)
      );

      expect(canStart(lobby)).toBe(starts);
    }
  );
});

describe("the Start Match button", () => {
  it("starts the lobby as it now stands in Firestore", async () => {
    stored.lobby = readyLobby(
      "street-bowl",
      sevensTeam("home", false),
      sevensTeam("away", false)
    );

    await startLobbyMatch("ABC123");

    expect(update).toHaveBeenCalledWith(
      { path: "games/ABC123" },
      expect.objectContaining({ status: "active" })
    );
  });

  it("refuses when the stored lobby changed to a format a team cannot play", async () => {
    stored.lobby = readyLobby(
      "street-bowl",
      sevensTeam("home", true),
      sevensTeam("away", false)
    );

    await expect(startLobbyMatch("ABC123")).rejects.toThrow(
      "Both coaches need a ready team that meets this game type's rules and the team value range."
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a club that entered a tournament after its coach picked it", async () => {
    const club = sevensTeam("home", false);
    club.club = {};
    stored.lobby = readyLobby("sevens", club, sevensTeam("away", false));
    stored.teams = {
      [`users/host/teams/${club.id}`]: dehydrateTeam({
        ...club,
        activeCompetitionId: "tournament-1-abc",
      }),
    };

    await expect(startLobbyMatch("ABC123")).rejects.toThrow(
      "home is playing a tournament. A club in a tournament plays no other games until the tournament ends."
    );
    expect(update).not.toHaveBeenCalled();
  });
});
