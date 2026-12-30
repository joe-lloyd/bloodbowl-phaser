import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { createComputerMatch } from "../../src/network/ComputerMatch";
import { type OnlineMatch } from "../../src/network/OnlineMatch";
import { createHeadlessOnlineMatch } from "../../src/network/headlessOnlineMatch";
import { createInMemoryTransportPair } from "../../src/network/transport";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { DEFAULT_SETTINGS, type LobbyDoc } from "../../src/firebase/lobby";
import { newMatch } from "../../src/rust/RustMatch";
import type { GameType } from "../../src/game/variants/gameTypes";
import { seated, teams } from "../utils/seatedLineup";

const openingFormat = z.object({
  gameType: z.string().optional(),
  venue: z.string().optional(),
});

const matches: OnlineMatch[] = [];
afterEach(() => {
  for (const match of matches.splice(0)) {
    match.close();
  }
  ServiceContainer.reset();
});

const format = () => {
  const state = ServiceContainer.getInstance().gameService.getState();
  return [state.gameType, state.venue];
};

describe("a friendly match on the local screen", () => {
  it("starts on the Beach Bowl sand when the coaches pick Beach Bowl", () => {
    const opening = newMatch({ teams: seated(), gameType: "beach-bowl" }, 7);
    expect(parseJson(opening, openingFormat)).toMatchObject({ gameType: "beach-bowl", venue: "beach" });
  });

  it("follows a competition fixture's game type over the friendly choice", () => {
    const opening = newMatch({
      teams: seated(),
      gameType: "beach-bowl",
      competitionContext: {
        gameType: "street-bowl",
        competitionType: "league",
        competitionId: "league-1",
        fixtureId: "f1",
      },
    }, 7);
    expect(parseJson(opening, openingFormat)).toMatchObject({ gameType: "street-bowl", venue: "street" });
  });

  it("keeps Sevens on the stadium with no format fields", () => {
    const opening = newMatch({ teams: seated() }, 7);
    expect(parseJson(opening, openingFormat)).not.toHaveProperty("gameType");
    expect(parseJson(opening, openingFormat)).not.toHaveProperty("venue");
  });
});

describe("a match against the computer", () => {
  it("plays the chosen game type", () => {
    const match = createComputerMatch({
      eventBus: new EventBus(),
      teams: seated(),
      humanTeamId: "team1",
      gameType: "street-bowl",
    });
    matches.push(match);
    expect(format()).toEqual(["street-bowl", "street"]);
  });
});

function lobbyFor(gameType: GameType): LobbyDoc {
  const { team1, team2 } = teams();
  return {
    code: "GUTTER",
    hostUid: "host",
    guestUid: "guest",
    status: "active",
    settings: { ...DEFAULT_SETTINGS, gameType },
    players: {
      host: { uid: "host", displayName: "Host", ready: true, team: team1 },
      guest: { uid: "guest", displayName: "Guest", ready: true, team: team2 },
    },
    createdAt: null,
  };
}

function venueOnline(lobby: LobbyDoc, uid: string, seed: number) {
  const [transport] = createInMemoryTransportPair();
  const match = createHeadlessOnlineMatch({
    lobby: structuredClone(lobby),
    user: {
      uid,
      displayName: uid,
      email: null,
      emailVerified: true,
      photoURL: null,
    },
    eventBus: new EventBus(),
    transport,
    seed,
  });
  matches.push(match);
  return format();
}

describe("an online match", () => {
  it("rolls the same Gutter Bowl venue on both machines from the shared seed (GB-P1)", () => {
    const lobby = lobbyFor("gutter-bowl");
    expect(venueOnline(lobby, "host", 8)).toEqual([
      "gutter-bowl",
      "gutter-street",
    ]);
    expect(venueOnline(lobby, "guest", 8)).toEqual([
      "gutter-bowl",
      "gutter-street",
    ]);
    expect(venueOnline(lobby, "host", 9)).toEqual([
      "gutter-bowl",
      "gutter-sewer",
    ]);
  });
});
