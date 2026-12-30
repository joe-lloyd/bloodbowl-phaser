import { GameService } from "../services/GameService";
import { ServiceContainer } from "../services/ServiceContainer";
import { NetworkedGameService } from "./NetworkedGameService";
import { HeadlessGame } from "../headless/HeadlessGame";
import { applySnapshotToTeams, deserializeGameState } from "../headless/serialization";
import { GameEventNames } from "../types/events";
import { GamePhase, SubPhase } from "../types/GameState";
import { fixturePaysWinnings } from "../game/rules/winnings";
import { seededRandom, startingFormat } from "../game/variants/startingFormat";
import { lobbyGameType } from "../firebase/lobby";
import { createComputerCoach, computerOwnsDecision } from "./computerCoach";
import {
  createAdaptedOnlineMatch,
  type CreateMatchOptions,
  type HeadlessCoachStart,
  type HeadlessMatchOpening,
  type OnlineSessionAdapter,
  restoreLobbyTeams,
} from "./OnlineMatch";

function startingState({ options, teams }: HeadlessMatchOpening) {
  const [team1, team2] = teams;
  const { lobby, seed } = options;
  const saved = lobby.snapshot ? lobby : null;
  if (saved?.snapshot) {
    restoreLobbyTeams(saved, [team1, team2]);
    applySnapshotToTeams(saved.snapshot, [team1, team2]);
    const initialState = deserializeGameState(saved.snapshot);
    if (lobby.competitionContext) initialState.competition = true;
    return { initialState };
  }
  const initialState = GameService.createMatchState({
    teams: [team1, team2],
    startingPhase: GamePhase.SETUP,
    startingSubPhase: SubPhase.INTRO,
    fixture: {
      paysWinnings: fixturePaysWinnings(lobby.competitionContext),
      competition: Boolean(lobby.competitionContext),
      pregameInducements: true,
    },
    ...startingFormat(
      {
        gameType: lobbyGameType(lobby),
        ...(!lobby.competitionContext && { venue: lobby.settings.venue }),
      },
      seededRandom(seed)
    ),
  });
  if (lobby.competitionContext?.knockout) initialState.knockout = true;
  return { initialState };
}

function openHeadless(opening: HeadlessMatchOpening) {
  const { options, teams, eventBus, resume } = opening;
  const { initialState } = startingState(opening);
  const container = ServiceContainer.initialize({
    eventBus,
    teams,
    initialState,
    seed: options.seed,
    gameServiceFactory: (inner) => new NetworkedGameService({
      inner,
      dispatch: (command) => opening.dispatch(command),
      pendingDecision: () => opening.pendingDecision(),
      eventBus,
    }),
    progressionEnabled: options.lobby.settings.progressionEnabled,
    ...(resume.rng !== undefined && { rngState: resume.rng }),
    ...(resume.matchStats !== undefined && { matchStatsState: resume.matchStats }),
    ...(resume.turnManager !== undefined && { turnManagerState: resume.turnManager }),
    ...(options.delay && { delay: options.delay }),
  });
  const game = new HeadlessGame({
    ctx: {
      eventBus,
      gameService: container.engineGameService,
      rng: container.rngService,
      teams,
      seed: options.seed,
      matchStats: container.matchStats,
    },
    kickingTeamId: resume.kickingTeamId,
  });
  return {
    game,
    engine: container.engineGameService,
    startCoach(input: HeadlessCoachStart) {
      if (!options.computer) return null;
      const coach = createComputerCoach({
        ...options.computer,
        game,
        eventBus: input.eventBus,
        computerTeamId: input.computerTeamId,
        mayAct: () => input.mayAct() && computerOwnsDecision(game, input.computerTeamId, input.hostTeamId),
        run: (command) => {
          if (command.type === "declare-action") input.sendSelection(command.playerId);
          else if (command.type === "end-activation" || command.type === "end-turn") input.sendSelection(null);
          return input.run(command);
        },
      });
      if (input.resuming) input.eventBus.once(GameEventNames.GameStateRestored, coach.start);
      else coach.start();
      return coach;
    },
  };
}

export function createHeadlessOnlineMatch(options: CreateMatchOptions) {
  const adapter = { kind: "headless", openHeadless } satisfies OnlineSessionAdapter;
  return createAdaptedOnlineMatch(options, adapter);
}
