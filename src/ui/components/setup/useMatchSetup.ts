import { useMemo, useState } from "react";
import { type NavigateFunction, useNavigate, useSearchParams } from "react-router-dom";
import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../../competition/computerTeamTemplates";
import {
  clearMatchSave,
  readMatchSave,
} from "../../../game/persistence/MatchSaveRepository";
import { mustAdvance } from "../../../game/progression/progression";
import {
  DEFAULT_GAME_TYPE,
  type GameType,
  isGameType,
} from "../../../game/variants/gameTypes";
import type { Venue } from "../../../game/variants/pitchLayouts";
import type { Difficulty } from "../../../simulation/ai/difficulty";
import type { Team } from "../../../types/Team";
import {
  keepOpponentArt,
  rosterReady,
  useOfflineArt,
  useOnline,
} from "../../hooks/useOfflineArt";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { useSignedInThen } from "../menu/signIn";
import { issueChip, teamIssues } from "./teamIssues";

export type Opponent = "human" | "computer" | "online";

interface MatchPlan {
  home: Team;
  away: Team;
  gameType: GameType;
  venue: Venue | undefined;
  opponent: Opponent;
  difficulty: Difficulty;
  progressionEnabled: boolean;
}

function playLocal(navigate: NavigateFunction, plan: MatchPlan): void {
  const shared = {
    progressionEnabled: plan.progressionEnabled,
    gameType: plan.gameType,
    ...(plan.venue && { venue: plan.venue }),
  };
  if (plan.opponent !== "computer") {
    void navigate("/play", {
      state: { team1: plan.home, team2: plan.away, ...shared },
    });
    return;
  }
  if (!plan.away.computerTemplateId) return;
  keepOpponentArt(plan.away.rosterName);
  const computerTeam = createComputerTeamFromTemplate(
    plan.away.computerTemplateId,
    { gameType: plan.gameType }
  );
  void navigate("/play/computer", {
    state: {
      team1: plan.home,
      team2: computerTeam,
      computerTeamId: computerTeam.id,
      difficulty: plan.difficulty,
      ...shared,
    },
  });
}

function replacesSave(): boolean {
  if (!readMatchSave()) return true;
  return confirm(
    "Starting a new match will replace your saved match. Continue?"
  );
}

function useComputerTeams(gameType: GameType): Team[] {
  return useMemo(
    () =>
      getComputerTeamTemplates({ gameType }).map((template) =>
        createComputerTeamFromTemplate(template.id, { gameType })
      ),
    [gameType]
  );
}

function useLinkedSetup() {
  const [searchParams] = useSearchParams();
  const gameTypeParam = searchParams.get("gameType");
  const gameType = isGameType(gameTypeParam) ? gameTypeParam : DEFAULT_GAME_TYPE;
  return { gameType, computer: searchParams.get("computer") };
}

function useArtMissing(): (team: Team) => boolean {
  const art = useOfflineArt();
  const online = useOnline();
  return (team) => art.worker && !online && !rosterReady(art, team.rosterName);
}

function useChoices(computerTeams: Team[], linkedComputer: string | null) {
  const initialComputer = computerTeams.find(
    (team) => team.computerTemplateId === linkedComputer
  );
  const [venue, setVenue] = useState<Venue | undefined>();
  const [home, setHome] = useState<Team | null>(null);
  const [away, setAway] = useState<Team | null>(initialComputer ?? null);
  const [opponent, setOpponentState] = useState<Opponent>(
    initialComputer ? "computer" : "human"
  );
  const [difficulty, setDifficulty] = useState<Difficulty>("standard");
  const [progressionEnabled, setProgressionEnabled] = useState(false);
  const setOpponent = (next: Opponent) => {
    if (next === opponent) return;
    setOpponentState(next);
    setAway(null);
  };
  return {
    venue,
    setVenue,
    home,
    setHome,
    away,
    setAway,
    opponent,
    setOpponent,
    difficulty,
    setDifficulty,
    progressionEnabled,
    setProgressionEnabled,
  };
}

type Choices = ReturnType<typeof useChoices>;

function useStart(gameType: GameType, choices: Choices, canStart: boolean) {
  const navigate = useNavigate();
  const signedInThen = useSignedInThen();
  const { home, away, venue, opponent } = choices;
  return () => {
    if (opponent === "online") {
      const pitch = venue ? `&venue=${venue}` : "";
      void signedInThen(() => {
        void navigate(`/online/host?gameType=${gameType}${pitch}`);
      });
      return;
    }
    if (!canStart || !home || !away || !replacesSave()) return;
    clearMatchSave();
    playLocal(navigate, {
      home,
      away,
      gameType,
      venue,
      opponent,
      difficulty: choices.difficulty,
      progressionEnabled: choices.progressionEnabled,
    });
  };
}

export function useMatchSetup() {
  const [library] = useTeamLibrary();
  const linked = useLinkedSetup();
  const { gameType } = linked;
  const computerTeams = useComputerTeams(gameType);
  const choices = useChoices(computerTeams, linked.computer);
  const artMissing = useArtMissing();
  const { home, away } = choices;
  const teams = library.filter((team) => !team.computerCoached);
  const blocking = [home, away]
    .filter((team): team is Team => team !== null)
    .flatMap((team) => team.players.filter(mustAdvance));
  const hosting = choices.opponent === "online";
  const canStart =
    hosting ||
    (home !== null &&
      away !== null &&
      home.id !== away.id &&
      blocking.length === 0);
  return {
    ...choices,
    gameType,
    teams,
    computerTeams,
    awayChoices: choices.opponent === "computer" ? computerTeams : teams,
    issues: (team: Team) => teamIssues(team, gameType, artMissing(team)),
    chip: (team: Team) => issueChip(team, gameType, artMissing(team)),
    blocking,
    hosting,
    canStart,
    start: useStart(gameType, choices, canStart),
  };
}

export type MatchSetup = ReturnType<typeof useMatchSetup>;
