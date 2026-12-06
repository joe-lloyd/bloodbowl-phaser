import type { FourSeating } from "../../src/game/seating";
import { PITCH_LAYOUTS } from "../../src/game/variants/pitchLayouts";
import type { Team } from "../../src/types/Team";

export function fourSeatsOf(teams: readonly [Team, Team, Team, Team]): FourSeating {
  const [home, away] = PITCH_LAYOUTS.stadium.frames;
  const [north, east, south, west] = teams;
  return {
    kind: "four",
    seats: [
      { index: 0, team: north, frame: home },
      { index: 1, team: east, frame: away },
      { index: 2, team: south, frame: home },
      { index: 3, team: west, frame: away },
    ],
  };
}
