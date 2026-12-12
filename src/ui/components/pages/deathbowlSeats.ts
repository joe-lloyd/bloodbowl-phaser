import { type Team, type TeamRoster } from "../../../types/Team";
import { type EntryProblem, entryProblems } from "../../../game/deathbowl/entry";
import { deathbowlComputerTeams } from "../../../game/deathbowl/computerTeams";
import { clubSquad } from "../../../game/rules/club";

export type DeathbowlTeams = readonly [Team, Team, Team, Team];

export interface DeathbowlEntryCheck {
  readonly blocks: readonly EntryProblem[];
  readonly notices: readonly EntryProblem[];
}

function travellingSquad(team: Team): Team {
  return team.club ? clubSquad(team, "deathbowl") : structuredClone(team);
}

export function enteredTeam(team: Team): Team {
  const entered = travellingSquad(team);
  entered.players = entered.players.filter(
    ({ playerKind }) => playerKind !== "star"
  );
  delete entered.draftInducements;
  return entered;
}

export function checkEntry(team: Team, roster: TeamRoster): DeathbowlEntryCheck {
  const entrant = team.club ? "club" : "team";
  return {
    blocks: entryProblems(enteredTeam(team), roster, entrant),
    notices: entryProblems(travellingSquad(team), roster, entrant).filter(
      ({ rule }) => rule === "DB-D4"
    ),
  };
}

export function computerSeats(
  team: Team,
  random: () => number = Math.random
): readonly [Team, Team, Team] {
  const [east, south, west] = deathbowlComputerTeams(3, [team.rosterName], random);
  if (!east || !south || !west)
    throw new Error("The arena needs three computer teams.");
  return [east, south, west];
}

export function deathbowlTeams(
  team: Team,
  computers: readonly [Team, Team, Team]
): DeathbowlTeams {
  return [enteredTeam(team), ...computers];
}
