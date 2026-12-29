import { TeamFactory } from "../game/TeamFactory";
import { appearanceOf } from "../game/names/playerIdentity";
import { arenaSquad } from "../game/deathbowl/squad";
import type { RosterName, Team } from "../types/Team";

function dressPlayers(team: Team, rosterName: RosterName, teamName: string) {
  for (const player of team.players) {
    const appearance = appearanceOf(
      { id: `${teamName}-${String(player.number)}`, positionName: player.positionName },
      rosterName
    );
    if (appearance) player.appearance = appearance;
  }
}

export function sandboxTeam(rosterName: RosterName, teamName: string, color: number): Team {
  const film = (globalThis as any).__film?.teams?.[rosterName];
  if (film) { teamName = film.name ?? teamName; color = film.color ?? color; }
  const team = TeamFactory.createTestTeam(rosterName, teamName, color);
  if (film) Object.assign(team, { coaches: 2, cheerleaders: 4, apothecary: true, dedicatedFans: 3, rerolls: 3 });
  film?.names?.forEach((name: string, i: number) => { const player = team.players[i]; if (player) player.playerName = name; });
  if (film?.color2 !== undefined) team.colors.secondary = film.color2;
  dressPlayers(team, rosterName, teamName);
  return team;
}

export function arenaTeam(rosterName: RosterName, teamName: string, color: number): Team {
  const film = (globalThis as any).__film?.teams?.[rosterName];
  if (film) { teamName = film.name ?? teamName; color = film.color ?? color; }
  const team = arenaSquad(rosterName, teamName, color);
  if (film) Object.assign(team, { coaches: 2, cheerleaders: 4, apothecary: true, dedicatedFans: 3, rerolls: 3 });
  film?.names?.forEach((name: string, i: number) => { const player = team.players[i]; if (player) player.playerName = name; });
  if (film?.color2 !== undefined) team.colors.secondary = film.color2;
  dressPlayers(team, rosterName, teamName);
  return team;
}
