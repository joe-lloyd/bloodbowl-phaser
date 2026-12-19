import type { Team } from "../types/Team";
import type { LobbyDoc } from "./lobby";

type FixtureSeats = Pick<LobbyDoc, "fixtureTeams" | "hostUid" | "guestUid" | "players">;

export function otherFixtureTeam(
  lobby: Pick<LobbyDoc, "fixtureTeams">,
  teamId: string | undefined
): Team | null {
  const teams = lobby.fixtureTeams;
  if (!teams) return null;
  return teamId === teams.home.id ? teams.away : teams.home;
}

export function guestFixtureTeam(lobby: FixtureSeats): Team | null {
  return otherFixtureTeam(lobby, lobby.players[lobby.hostUid]?.team?.id);
}

export function fixtureSidesSplit(lobby: FixtureSeats): boolean {
  if (!lobby.fixtureTeams || !lobby.guestUid) return true;
  return lobby.players[lobby.guestUid]?.team?.id === guestFixtureTeam(lobby)?.id;
}

export function fixtureTeamToTake(
  lobby: FixtureSeats & Pick<LobbyDoc, "status">,
  uid: string
): Team | null {
  if (lobby.status !== "lobby" || uid !== lobby.guestUid) return null;
  const due = guestFixtureTeam(lobby);
  return due && lobby.players[uid]?.team?.id !== due.id ? due : null;
}
