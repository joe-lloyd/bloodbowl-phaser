import type { CompetitionContext } from "../competition/types";
import { readMatchSave } from "../game/persistence/MatchSaveRepository";
import type { SeatedTeams } from "../game/seating";
import type { GameType } from "../game/variants/gameTypes";
import type { Venue } from "../game/variants/pitchLayouts";
import type { MatchSave } from "../headless/serialization";
import { getActiveOnlineMatch } from "../network/OnlineMatch";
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
}

const isRoute = (state: unknown): state is RouteState =>
  typeof state === "object" && state !== null;

const difficultyOf = (id: string | undefined) =>
  DIFFICULTIES.find((level) => level.id === id)?.id ?? "standard";

const routedTeams = ({ team1, team2 }: RouteState): SeatedTeams | undefined =>
  team1 && team2 ? [team1, team2] : undefined;

function againstComputer(
  teams: SeatedTeams | undefined,
  computerTeamId: string | undefined
): Pick<RustMatchStart, "teams" | "viewer"> | null {
  const human = teams?.find(({ id }) => id !== computerTeamId);
  if (!teams || !human) return null;
  return {
    teams: structuredClone(teams),
    viewer: { company: "computer", teamId: human.id },
  };
}

function savedComputerMatch(): RustMatchStart | null {
  const save = readMatchSave();
  const computer = save?.computer;
  if (!save || !computer || !("computerTeamId" in computer)) return null;
  const { computerTeamId: teamId, difficulty } = computer;
  const seats = againstComputer(save.teams, teamId);
  return seats && { ...seats, save, computer: { teamId, difficulty: difficultyOf(difficulty) } };
}

function newComputerMatch(route: RouteState): RustMatchStart | null {
  const { computerTeamId: teamId, difficulty } = route;
  const seats = againstComputer(routedTeams(route), teamId);
  if (!seats || teamId === undefined) return null;
  return { ...seats, computer: { teamId, difficulty: difficultyOf(difficulty) } };
}

function hotSeatMatch(props: StartProps, route: RouteState): RustMatchStart | null {
  if (props.teams) return { teams: props.teams };
  const saved = readMatchSave();
  const save = route.resumeSave ?? (saved?.computer ? undefined : saved);
  const teams = save?.teams ?? routedTeams(route);
  return teams ? { teams, save: save ?? undefined } : null;
}

export function matchStart(props: StartProps, location: unknown): RustMatchStart | null {
  const route = isRoute(location) ? location : {};
  const active = getActiveOnlineMatch();
  const start =
    active?.kind === "computer"
      ? (savedComputerMatch() ?? newComputerMatch(route))
      : hotSeatMatch(props, route);
  if (!start) return null;
  active?.close();
  return {
    ...start,
    progressionEnabled: props.progressionEnabled ?? route.progressionEnabled,
    competitionContext: props.competitionContext ?? route.competitionContext,
    gameType: route.gameType,
    venue: route.venue,
  };
}
