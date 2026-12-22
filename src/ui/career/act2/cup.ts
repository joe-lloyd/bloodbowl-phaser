import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { placings } from "../../../game/deathbowl/placings";
import type { Team } from "../../../types/Team";
import { firstDivision } from "./league";
import { chitsForSave, cupSaves } from "./ledger";
import { rested } from "./result";
import { fixtureTeam, opponentTeam } from "./teams";

export const cupTitle = "The closing cup";

export function cupTeams(run: Pick<Career, "name" | "club" | "crew">, two: ActTwo): [Team, Team, Team, Team] {
  const { riveters, kilnMen, crown } = firstDivision;
  return [fixtureTeam(run, two), opponentTeam(riveters, two), opponentTeam(kilnMen, two), opponentTeam(crown, two)];
}

interface CupResult {
  teams: Pick<Team, "id" | "name">[];
  score: Record<string, number>;
  points?: Record<string, number>;
}

export function applyCup(two: ActTwo, { teams, score, points = {} }: CupResult, ourId: string): ActTwo {
  const rows = placings(teams.map(({ id }) => ({ teamId: id, points: points[id] ?? 0, touchdowns: score[id] ?? 0 })));
  const named = rows.map(row => ({ club: teams.find(({ id }) => id === row.teamId)?.name ?? "", points: row.points, touchdowns: row.touchdowns }));
  const place = rows.find(row => row.teamId === ourId)?.place ?? rows.length;
  return { ...two, club: two.club.map(player => rested(player)), cup: { place, rows: named }, lines: [] };
}

export function chits({ fixtures = [] }: Pick<ActTwo, "fixtures">) {
  return fixtures.filter(({ us, them }) => us >= them).length;
}

export function rescues(two: Pick<ActTwo, "fixtures" | "cup">) {
  const placed = two.cup ? cupSaves[two.cup.place - 1] ?? 0 : 0;
  return placed + Number(chits(two) >= chitsForSave);
}
