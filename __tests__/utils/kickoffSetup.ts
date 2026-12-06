import { z } from "zod";
import type { CommandResponse } from "../../src/headless/protocol";
import { GameEventNames } from "../../src/types/events";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type ScenarioSetup } from "../../src/types/Scenario";

const sevenPlayers = (x: number) =>
  Array.from({ length: 7 }, (_, playerIndex) => ({
    playerIndex,
    x,
    y: playerIndex + 2,
  }));

export const kickoffSetup = (
  team1X: number,
  team2X: number,
  turn?: number
): ScenarioSetup => ({
  team1Placements: sevenPlayers(team1X),
  team2Placements: sevenPlayers(team2X),
  activeTeam: "team2",
  ...(turn !== undefined && { turn }),
  phase: GamePhase.KICKOFF,
  subPhase: SubPhase.ROLL_KICKOFF,
});

export const landingSquareOf = (events: CommandResponse["events"]) =>
  z
    .union([
      z.object({
        landingSquare: z.union([
          z.object({ x: z.number(), y: z.number() }),
          z.null(),
        ]),
      }),
      z.undefined(),
    ])
    .parse(
      events.find((event) => event.name === GameEventNames.KickoffBallLanding)
        ?.data
    )?.landingSquare;
