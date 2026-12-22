import type { Result } from "../../src/boundary/career";
import { foldMatchSummaryIntoCareers } from "../../src/game/progression/careerStats";
import { type ActiveFormat, DEATHBOWL_FORMAT, formatOf, keepMatchFormat } from "../../src/game/variants/activeMatch";
import type { Weather } from "../../src/game/rules/weather";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { coachFor } from "../../src/simulation/ai/difficulty";
import { type Candidate, enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { prepareSimInducements } from "../../src/simulation/runMatch";
import { GameEventNames } from "../../src/types/events";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { Team } from "../../src/types/Team";
import { type Drive, finish } from "../../src/ui/career/drives";
import { entry } from "../../src/ui/career/squad";

const coach = coachFor("standard");
const turnLimit = 12_000;
const nominations = 6;

class Table {
  readonly game: HeadlessGame;
  private readonly rng;
  private kicking: string | null = null;
  private refused = new Set<string>();

  constructor(game: HeadlessGame, seed: number) {
    this.game = game;
    this.rng = createCoachRng(seed);
  }

  private async decide() {
    const { game, rng, refused } = this;
    const state = game.ctx.gameService.getState();
    if (state.subPhase === SubPhase.SETUP_KICKING) this.kicking = state.activeTeamId;
    const point = await enumerateDecision(game, this.kicking);
    const candidates = point.candidates.filter(({ commands }) => !refused.has(JSON.stringify(commands)));
    if (candidates.length === 0) throw new Error("nothing legal to do in " + state.phase);
    const choice = await coach.choose({ game, snapshot: game.snapshot(), point: { ...point, candidates }, rng });
    return { teamId: point.teamId, candidate: candidates[choice.index] ?? entry(candidates, 0) };
  }

  private async act(teamId: string, { commands }: Candidate, over: () => boolean) {
    for (const command of commands) {
      if (over()) return;
      const response = await this.game.execute(command);
      if (!response.ok) {
        this.refused.add(JSON.stringify(commands));
        return;
      }
      if (command.type === "kick-ball") this.kicking = teamId;
      this.refused.clear();
    }
  }

  async play(finished: () => boolean = () => false) {
    const { gameService } = this.game.ctx;
    const format = formatOf(gameService.getState());
    const over = () => finished() || gameService.getState().phase === GamePhase.GAME_OVER;
    for (let turn = 0; !over(); turn++) {
      if (turn > turnLimit) throw new Error("the match never ended");
      keepMatchFormat(format);
      const { teamId, candidate } = await this.decide();
      await this.act(teamId, candidate, over);
    }
  }
}

export async function playDrive(drive: Drive, seed: number): Promise<Result> {
  const { teams, opening: { state, kicking } } = drive;
  const game = new HeadlessGame({
    seed, teams, initialState: state, kickingTeamId: kicking,
    turnManagerState: {
      turnCounts: { [state.turn.teamId]: state.turn.turnNumber, [kicking]: state.turn.turnNumber - 1 },
      driveKickingTeamId: kicking, firstHalfKickingTeamId: kicking, turnoverInProgress: false,
    },
  });
  const { eventBus } = game.ctx;
  const ends: Result[] = [];
  let passed = false;
  eventBus.on(GameEventNames.PassCompleted, ({ playerId, catcherId }) => {
    const { players } = teams[0];
    passed ||= players.some(({ id, number }) => id === playerId && number === 2) && players.some(({ id }) => id === catcherId);
  });
  eventBus.on(GameEventNames.Touchdown, goal => { ends.push(finish(drive, state, goal)); });
  eventBus.on(GameEventNames.PhaseChanged, ({ phase }) => {
    if (phase === GamePhase.HALFTIME || phase === GamePhase.GAME_OVER) ends.push(finish(drive, state));
  });
  await new Table(game, seed).play(() => ends.length > 0);
  const result = entry(ends, 0);
  return drive.stop === "Brass" ? { ...result, objective: { task: "Pass from #2", met: passed } } : result;
}

interface Booking {
  teams: readonly Team[];
  format?: ActiveFormat;
  weather?: Weather;
  score?: Record<string, number>;
}

function settle({ ctx: { gameService, matchStats } }: HeadlessGame, seed: number) {
  const teams = [...gameService.getTeams()];
  for (const { id } of teams) {
    const nominees = matchStats.getEligibleMvpPlayers(id).slice(0, nominations);
    if (nominees.length > 0) matchStats.awardMvp(id, nominees, 1 + seed % nominees.length);
  }
  foldMatchSummaryIntoCareers(teams, matchStats.applySpp(teams));
}

export async function playMatch({ teams, format = DEATHBOWL_FORMAT, weather, score }: Booking, seed: number) {
  const pair = teams.length === 2;
  const game = new HeadlessGame({ seed, teams, startingPhase: GamePhase.SETUP, format, progressionEnabled: pair });
  const { gameService } = game.ctx;
  const opening = gameService.getState();
  if (weather) opening.weather = weather;
  Object.assign(opening.score, score);
  if (pair) await prepareSimInducements(game, false);
  await new Table(game, seed).play();
  if (pair) settle(game, seed);
  const { score: goals, points = {} } = gameService.getState();
  return { teams: [...gameService.getTeams()], score: goals, points };
}
