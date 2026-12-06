import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { type Weather } from "../../src/game/rules/weather";
import type { MatchFormat } from "../../src/game/variants/activeMatch";
import {
  catchModifier,
  passModifier,
  pickUpModifier,
} from "../../src/game/kickoff/ballConditions";
import { getDriveEffects } from "../../src/game/kickoff/driveEffects";
import { heatwaveCasualties } from "../../src/game/kickoff/driveHazards";
import { forceDice } from "../utils/test-helpers";
import { rushModifier } from "../../src/game/inducements/matchInducements";
import {
  BEACH,
  BEACH_SETUP,
  GUTTER_SETUP,
  GUTTER_SEWER,
  GUTTER_STREET,
  STREET,
  STREET_SETUP,
  playerOf,
  statusesOf,
  variantGame,
  variantKick,
} from "./variantKickoffs";

const playing = (format: typeof GUTTER_SEWER, weather: Weather) =>
  variantGame({ format, setup: GUTTER_SETUP, weather, phase: GamePhase.PLAY });

const passingGame = (format: MatchFormat, weather: Weather) =>
  new HeadlessGame({
    seed: 1,
    format,
    scenario: {
      id: "weather-pass",
      name: "Weather pass",
      description: "",
      setup: {
        team1Placements: [{ playerIndex: 0, x: 12, y: 5 }],
        team2Placements: [{ playerIndex: 0, x: 2, y: 9 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ballPosition: { x: 12, y: 5 },
        weather,
      },
    },
  });

describe("Weather rules out long passes", () => {
  it.each([
    { weather: "Smog", format: STREET, allowed: "a Quick Pass" },
    { weather: "Snow", format: STREET, allowed: "a Quick or Short Pass" },
    {
      weather: "Clouds of Smog",
      format: GUTTER_STREET,
      allowed: "a Quick or Short Pass",
    },
  ] as const)(
    "$weather refuses a Long Pass: only $allowed may be attempted",
    async ({ weather, format, allowed }) => {
      const game = passingGame(format, weather);
      const passer = playerOf(game, "team1", 0);
      await game.execute({
        type: "declare-action",
        playerId: passer.id,
        action: "pass",
      });

      const refused = await game.execute({
        type: "pass",
        playerId: passer.id,
        x: 3,
        y: 5,
      });

      expect(refused.ok).toBe(false);
      expect(refused.reason).toContain(
        `${weather}: only ${allowed} may be attempted`
      );
    }
  );
});

describe("Weather on Rush", () => {
  it.each([
    { weather: "Snow", format: STREET, setup: STREET_SETUP, modifier: -1 },
    { weather: "Sudden Downpour", format: GUTTER_STREET, setup: GUTTER_SETUP, modifier: -1 },
    { weather: "Spilt Sewage", format: GUTTER_SEWER, setup: GUTTER_SETUP, modifier: -2 },
    { weather: "Normal", format: STREET, setup: STREET_SETUP, modifier: 0 },
  ] as const)("$weather changes every Rush by $modifier", ({ weather, format, setup, modifier }) => {
    const game = variantGame({ format, setup, weather, phase: GamePhase.PLAY });
    const rusher = playerOf(game, "team1", 0);
    expect(rushModifier(game.ctx.gameService.getState(), rusher)).toBe(modifier);
  });
});

describe("Weather modifiers on the ball", () => {
  it("Rain and Pouring Rain take 1 off catches and pick-ups", () => {
    const rain = variantGame({
      format: STREET,
      setup: STREET_SETUP,
      weather: "Rain",
      phase: GamePhase.PLAY,
    }).ctx.gameService.getState();
    const pouring = variantGame({
      format: BEACH,
      setup: BEACH_SETUP,
      weather: "Pouring Rain",
      phase: GamePhase.PLAY,
    }).ctx.gameService.getState();

    expect([
      pickUpModifier(rain),
      catchModifier(rain),
      pickUpModifier(pouring),
      catchModifier(pouring),
    ]).toEqual([-1, -1, -1, -1]);
  });

  it("Wind and Howling Winds take 1 off passing", () => {
    const wind = variantGame({ format: STREET, setup: STREET_SETUP, weather: "Wind", phase: GamePhase.PLAY }).ctx.gameService.getState();
    const howling = playing(GUTTER_STREET, "Howling Winds").ctx.gameService.getState();

    expect([passModifier(wind, "Quick Pass"), passModifier(howling, "Quick Pass")]).toEqual([-1, -1]);
  });

  it("GB-W11 Sudden Downpour takes 1 off pick-ups, and It's Getting Warm takes 1 off pick-ups and catches", () => {
    const downpour = playing(GUTTER_STREET, "Sudden Downpour").ctx.gameService.getState();
    const warm = playing(GUTTER_SEWER, "It's Getting Warm").ctx.gameService.getState();

    expect([pickUpModifier(downpour), catchModifier(downpour)]).toEqual([-1, 0]);
    expect([pickUpModifier(warm), catchModifier(warm)]).toEqual([-1, -1]);
  });

  it("BB-W12 Tropical Storm turns every kick-off into a touchback", async () => {
    const { response } = await variantKick({ format: BEACH, setup: BEACH_SETUP, dice: [4, 6], weather: "Tropical Storm" });

    expect(response.events.find((event) => event.name === GameEventNames.KickoffBallLanding)?.data).toEqual({
      landingSquare: null,
      isTouchback: true,
    });
  });

  it("a Street Bowl match on Normal plays its kick-off like any other", async () => {
    const { response } = await variantKick({ format: STREET, setup: STREET_SETUP, dice: [4, 5], weather: "Normal" });

    expect(response.events.find((event) => event.name === GameEventNames.KickoffBallLanding)?.data).toEqual({
      landingSquare: { x: 20, y: 3 },
      isTouchback: false,
    });
  });
});

describe("Weather hazards at the end of a turn or drive", () => {
  it("GB-W2 Unbearable Stench lays a random standing player Prone at the end of a turn", async () => {
    const game = playing(GUTTER_SEWER, "Unbearable Stench");
    forceDice(game.ctx.rng, [1]);

    await game.execute({ type: "end-turn" });

    expect(statusesOf(game, "team1")[0]).toBe("Prone");
    expect([...statusesOf(game, "team1").slice(1), ...statusesOf(game, "team2")]).not.toContain("Prone");
  });

  it("GB-W12 A Stormy Night knocks a random player over on a 1 and leaves them be otherwise", async () => {
    const stormy = playing(GUTTER_STREET, "A Stormy Night");
    const calm = playing(GUTTER_STREET, "A Stormy Night");
    forceDice(stormy.ctx.rng, [1, 1, 1, 1]);
    forceDice(calm.ctx.rng, [2]);

    await stormy.execute({ type: "end-turn" });
    await calm.execute({ type: "end-turn" });

    expect(statusesOf(stormy, "team1")[0]).toBe("Prone");
    expect(statusesOf(calm, "team1")).not.toContain("Prone");
  });

  it("GB-W12 Underground Heatwave keeps out every player who rolls a 1 at the end of a drive", () => {
    const game = playing(GUTTER_SEWER, "Underground Heatwave");
    const players = [playerOf(game, "team1", 0), playerOf(game, "team1", 1), playerOf(game, "team2", 0)];
    forceDice(game.ctx.rng, [1, 4, 1]);

    expect(heatwaveCasualties(players, game.ctx.gameService.getDiceController()).map((player) => player.id)).toEqual([
      "team1-player-1",
      "team2-player-1",
    ]);
  });
});

describe("GB-KW12 Swarm of Rats", () => {
  it("knocks over a player who ends an activation by the wall on a 1", async () => {
    const game = playing(GUTTER_SEWER, "No More Disgusting Than Usual");
    getDriveEffects(game.ctx.gameService.getState()).conditions = ["swarm-of-rats"];
    const runner = playerOf(game, "team1", 3);
    forceDice(game.ctx.rng, [1, 1, 1]);

    await game.execute({ type: "declare-action", playerId: runner.id, action: "move" });
    await game.execute({ type: "move", playerId: runner.id, path: [{ x: 10, y: 1 }, { x: 10, y: 0 }] });
    await game.execute({ type: "end-activation", playerId: runner.id });

    expect(runner).toMatchObject({ gridPosition: { x: 10, y: 0 }, status: "Prone" });
  });
});
