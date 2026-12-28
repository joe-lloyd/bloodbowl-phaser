import type { CompetitionStatus } from "./types";

interface HeldTeam {
  readonly id: string;
}

interface HeldEntrant {
  readonly id: string;
  readonly teamId: string;
  readonly withdrawn?: boolean;
}

interface OffSeason {
  readonly dropped?: readonly string[];
}

interface HoldingCompetition {
  readonly type: "league" | "tournament";
  readonly status: CompetitionStatus;
  readonly entrants: readonly HeldEntrant[];
  readonly offSeason?: OffSeason;
  readonly nextSeasonId?: string;
}

export function heldForNextSeason(team: HeldTeam, competition: HoldingCompetition): boolean {
  //@ verify
  //@ ensures \result === true ==> competition.type === "league" && competition.offSeason !== undefined && !competition.nextSeasonId
  //@ ensures \result === true ==> exists(entrant: HeldEntrant, competition.entrants.includes(entrant) && entrant.teamId === team.id)
  //@ ensures competition.type === "league" && competition.offSeason !== undefined && !competition.nextSeasonId && exists(entrant: HeldEntrant, competition.entrants.includes(entrant) && entrant.teamId === team.id && (competition.offSeason.dropped === undefined || !competition.offSeason.dropped.includes(entrant.id))) ==> \result === true
  //@ ensures competition.offSeason !== undefined && competition.offSeason.dropped !== undefined && forall(entrant: HeldEntrant, competition.entrants.includes(entrant) && entrant.teamId === team.id ==> competition.offSeason.dropped.includes(entrant.id)) ==> \result === false
  if (competition.type !== "league" || !competition.offSeason) return false;
  if (competition.nextSeasonId) return false;
  const dropped = competition.offSeason.dropped ?? [];
  return competition.entrants.some((entrant) => entrant.teamId === team.id && !dropped.includes(entrant.id));
}

export function lockIsStale(team: HeldTeam, competition: HoldingCompetition | null): boolean {
  //@ verify
  //@ ensures competition === null ==> \result === false
  //@ ensures competition !== null && heldForNextSeason(team, competition) ==> \result === false
  //@ ensures competition !== null && competition.status !== "complete" && exists(entrant: HeldEntrant, competition.entrants.includes(entrant) && entrant.teamId === team.id && entrant.withdrawn !== true) ==> \result === false
  //@ ensures competition !== null && competition.status === "complete" && !heldForNextSeason(team, competition) ==> \result === true
  //@ ensures competition !== null && !heldForNextSeason(team, competition) && forall(entrant: HeldEntrant, competition.entrants.includes(entrant) && entrant.teamId === team.id ==> entrant.withdrawn === true) ==> \result === true
  if (!competition) return false;
  if (heldForNextSeason(team, competition)) return false;
  if (competition.status === "complete") return true;
  return competition.entrants.every((entrant) => !(entrant.teamId === team.id && !entrant.withdrawn));
}
