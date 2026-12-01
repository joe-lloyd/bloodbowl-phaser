import { getRosterByRosterName } from "../../../data/RosterTemplates";
import { friendlyRefusal } from "../../../game/rules/club";
import { validateInsignificant } from "../../../game/rules/insignificant";
import { validateRosterLegality } from "../../../game/rules/rosterLegality";
import {
  GAME_TYPE_LABELS,
  type GameType,
} from "../../../game/variants/gameTypes";
import type { Team } from "../../../types/Team";

const NOT_SAVED_OFFLINE =
  "Not saved for offline play. Open the game online once to save its art.";

export function teamIssues(
  team: Team,
  gameType: GameType,
  artMissing: boolean
): string[] {
  const issues: string[] = [];
  const insignificantError = validateInsignificant(team.players);
  if (insignificantError) issues.push(insignificantError);
  const locked = friendlyRefusal(team);
  if (locked) issues.push(locked);
  try {
    const roster = getRosterByRosterName(team.rosterName);
    issues.push(
      ...validateRosterLegality(team, roster, gameType).map((v) => v.detail)
    );
  } catch {
    issues.push(`Unknown roster ${team.rosterName}`);
  }
  if (artMissing) issues.push(NOT_SAVED_OFFLINE);
  return issues;
}

export function issueChip(
  team: Team,
  gameType: GameType,
  artMissing: boolean
): string {
  if (friendlyRefusal(team)) return "In a tournament";
  if (artMissing) return "Not saved offline";
  return `Not ${GAME_TYPE_LABELS[gameType]}`;
}

export function matchesFilter(team: Team, filter: string): boolean {
  const query = filter.trim().toLowerCase();
  if (!query) return true;
  return (
    team.name.toLowerCase().includes(query) ||
    team.rosterName.toLowerCase().includes(query)
  );
}
