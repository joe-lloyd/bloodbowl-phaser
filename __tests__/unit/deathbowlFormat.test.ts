import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  activateMatchFormat,
  activeMatchFormat,
  activeRules,
  DEATHBOWL_FORMAT,
  SEVENS_FORMAT,
  withMatchFormat,
} from "../../src/game/variants/activeMatch";
import {
  gameTypeRules,
  matchTypeRules,
} from "../../src/game/variants/gameTypeRules";
import { GAME_TYPES } from "../../src/game/variants/gameTypes";
import { GameConfig } from "../../src/config/GameConfig";
import {
  gameTypeSchema,
  matchTypeSchema,
} from "../../src/boundary/schemas/GameType";
import { lobbySettingsSchema } from "../../src/boundary/schemas/LobbySettings";

const ONE_BALL = {
  ballCount: 1,
  rerollsRefillAtHalf: true,
  teamMateThrowUsesPass: false,
  passesMayTargetRivals: true,
  result: "touchdowns",
};

afterEach(() => {
  activateMatchFormat(SEVENS_FORMAT);
});

describe("the active rules", () => {
  it("answer with the Deathbowl record on the arena instead of throwing", () => {
    activateMatchFormat(DEATHBOWL_FORMAT);

    expect(activeRules()).toBe(matchTypeRules("deathbowl"));
    expect(activeMatchFormat()).toEqual({
      gameType: "deathbowl",
      venue: "deathbowl",
    });
    expect(GameConfig.TURNS_PER_HALF).toBe(6);
  });

  it("refuses the arena for a two-team game type", () => {
    expect(() => {
      activateMatchFormat({ gameType: "sevens", venue: "deathbowl" });
    }).toThrow("deathbowl is not a sevens venue.");
  });

  it("give every two-team format the record it had", () => {
    const answers = GAME_TYPES.flatMap((gameType) =>
      gameTypeRules(gameType).venues.map((venue) =>
        withMatchFormat({ gameType, venue }, () => {
          const rules = activeRules();
          return {
            venue,
            same: rules === gameTypeRules(gameType),
            turnsPerHalf: rules.turnsPerHalf,
            maxOnPitch: rules.setup.maxOnPitch,
            format: rules.format,
          };
        })
      )
    );

    expect(answers).toEqual(
      [
        "stadium",
        "gutter-street",
        "gutter-sewer",
        "street",
        "beach",
      ].map((venue) => ({
        venue,
        same: true,
        turnsPerHalf: 6,
        maxOnPitch: 7,
        format: ONE_BALL,
      }))
    );
  });
});

const lobby = (gameType: string) =>
  lobbySettingsSchema.safeParse({
    turnSeconds: 60,
    timeoutBankMs: 0,
    progressionEnabled: false,
    gameType,
  }).success;

describe("Deathbowl stays out of listed game types", () => {

  it("is refused by the schemas for teams, leagues, clubs and lobbies", () => {
    expect(gameTypeSchema.safeParse("deathbowl").success).toBe(false);
    expect([lobby("sevens"), lobby("deathbowl")]).toEqual([true, false]);
    expect(matchTypeSchema.safeParse("deathbowl").success).toBe(true);
  });

  it("is missing from the game types the Firestore rules accept", () => {
    const rules = readFileSync(
      path.join(__dirname, "../../firestore.rules"),
      "utf8"
    );
    const listed = [
      ...rules.matchAll(/get\('gameType', 'sevens'\)\s+in \[([^\]]+)\]/g),
    ].map(([, list]) => list);

    expect(listed).toEqual([
      "'sevens', 'gutter-bowl', 'street-bowl', 'beach-bowl'",
    ]);
  });
});
