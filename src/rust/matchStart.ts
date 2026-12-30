import { readDeathbowlEntry } from "../boundary/deathbowlEntry";
import type { CompetitionContext } from "../competition/types";
import { deathbowlSaveSlot, readMatchSave } from "../game/persistence/MatchSaveRepository";
import type { SeatedTeams } from "../game/seating";
import type { GameType } from "../game/variants/gameTypes";
import type { Venue } from "../game/variants/pitchLayouts";
import type { MatchSave } from "../headless/serialization";
import { DIFFICULTIES } from "../simulation/ai/difficulty";
import type { Team } from "../types/Team";
import type { RustMatchStart } from "./RustMatch";

interface RouteState {
  team1?: Team;
  team2?: Team;
  competitionContext?: CompetitionContext;
  progressionEnabled?: boolean;
  resumeSave?: MatchSave;
  gameType?: GameType;
  venue?: Venue;
  computerTeamId?: string;
  difficulty?: string;
}

interface StartProps {
  teams?: SeatedTeams | undefined;
  progressionEnabled?: boolean | undefined;
  competitionContext?: CompetitionContext | undefined;
  opponents?: "computer" | "deathbowl" | undefined;
}

const isRoute = (state: unknown): state is RouteState =>
  typeof state === "object" && state !== null;

const difficultyOf = (id: string | undefined) =>
  DIFFICULTIES.find((level) => level.id === id)?.id ?? "standard";

const routedTeams = ({ team1, team2 }: RouteState): SeatedTeams | undefined =>
  team1 && team2 ? [team1, team2] : undefined;

function computerSeats(teams: SeatedTeams | undefined, opponent: string | undefined, level: string | undefined): RustMatchStart | null {
  if (!teams?.some(({ id }) => id === opponent)) return null;
  const human = teams.find(({ id }) => id !== opponent);
  if (!human) return null;
  const computer = { humanTeamId: human.id, difficulty: difficultyOf(level) };
  return { teams: structuredClone(teams), computer };
}

function computerMatch(route: RouteState): RustMatchStart | null {
  const save = readMatchSave();
  const computer = save?.computer;
  if (save && computer && "computerTeamId" in computer) {
    const seats = computerSeats(save.teams, computer.computerTeamId, computer.difficulty);
    return seats && { ...seats, save };
  }
  return computerSeats(routedTeams(route), route.computerTeamId, route.difficulty);
}

function deathbowlMatch(location: unknown): RustMatchStart | null {
  const save = deathbowlSaveSlot.read();
  const seats = save?.computer;
  if (save && seats && "humanTeamId" in seats) {
    const { humanTeamId, difficulty } = seats;
    return {
      teams: structuredClone(save.teams),
      save,
      computer: { humanTeamId, difficulty: difficultyOf(difficulty) },
    };
  }
  const entry = readDeathbowlEntry(location);
  if (!entry) return null;
  const { teams, humanTeamId, difficulty } = entry;
  return { teams, computer: { humanTeamId, difficulty } };
}

function hotSeatMatch(props: StartProps, route: RouteState): RustMatchStart | null {
  if (props.teams) return { teams: props.teams };
  const saved = readMatchSave();
  const save = route.resumeSave ?? (saved?.computer ? undefined : saved);
  const teams = save?.teams ?? routedTeams(route);
  return teams ? { teams, save: save ?? undefined } : null;
}

export function matchStart(props: StartProps, location: unknown): RustMatchStart | null {
  if (props.opponents === "deathbowl") return deathbowlMatch(location);
  const route = isRoute(location) ? location : {};
  const start = props.opponents === "computer" ? computerMatch(route) : hotSeatMatch(props, route);
  if (!start) return null;
  return {
    ...start,
    progressionEnabled: props.progressionEnabled ?? route.progressionEnabled,
    competitionContext: props.competitionContext ?? route.competitionContext,
    gameType: route.gameType,
    venue: route.venue,
  };
}
