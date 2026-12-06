import { stabilizeIds } from "../../src/headless/createHeadlessGame";
import { createLineupTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";

export const teams = () => ({
  team1: stabilizeIds(createLineupTeam(RosterName.HUMAN, "H", 1), "team1"),
  team2: stabilizeIds(createLineupTeam(RosterName.ORC, "O", 2), "team2"),
});

export const seated = () => {
  const { team1, team2 } = teams();
  return [team1, team2] as const;
};
