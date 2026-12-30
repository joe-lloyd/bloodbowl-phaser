import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { createComputerTeamFromTemplate } from "../../../src/competition/computerTeamTemplates";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import { GamePhase } from "../../../src/types/GameState";
import { makeCoach } from "../../../src/simulation/commands/shared";
import {
  type MatchSpec,
  type MatchRecording,
  type RecordedStep,
  holdSimDesperateMeasures,
  runMatch,
} from "../../../src/simulation/runMatch";
import { createLuckLedger } from "./luck";
import { createTelemetry } from "./telemetry";
import { addUsage, emptyUsage } from "../../../src/simulation/telemetry";
import type { StudyGame, StudyJob } from "./model";
import type { SimulationReport } from "../../../src/boundary/nativeSimulator";
import type { Player } from "../../../src/types/Player";
import type { Team } from "../../../src/types/Team";
import type { Coach } from "../../../src/simulation/coach";
import { InjuryType } from "../../../src/types/Player";
import { computerInducementPurchases } from "../../../src/game/inducements/computerPurchases";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import type {
  InducementOffer,
  InducementSelectionLine,
} from "../../../src/types/Inducements";
import { startingFreeInducements } from "../../../src/game/inducements/catalog";
import { DEFAULT_GAME_TYPE } from "../../../src/game/variants/gameTypes";

async function mustExecute(
  game: HeadlessGame,
  command: HeadlessCommand,
  team: 0 | 1
): Promise<RecordedStep> {
  const response = await game.execute(command);
  if (!response.ok)
    throw new Error(`${command.type} refused: ${String(response.reason)}`);
  return { command, ok: true, team, label: "Buy inducements" };
}

export type Shopper = (
  offer: InducementOffer,
  teamId: string
) => InducementSelectionLine[];

export interface StudySides {
  teams?: [Team, Team];
  coaches?: [Coach, Coach];
  shops?: [Shopper, Shopper];
  trace?: boolean;
}

export function withInducementFlag<Job extends StudyJob>(
  jobs: Job[],
  args: readonly string[]
): Job[] {
  const inducements = !args.includes("--no-inducements");
  const measures = args.includes("--desperate-measures");
  return jobs.map((job) => ({
    ...job,
    inducements,
    ...(measures && { desperateMeasures: true }),
  }));
}

async function settleInducements(
  game: HeadlessGame,
  shops: [Shopper, Shopper] | null
): Promise<RecordedStep[]> {
  const offer = game.ctx.gameService.getInducementOffer();
  const steps: RecordedStep[] = [];
  for (const [team, teamId] of [
    game.ctx.teams[0].id,
    game.ctx.teams[1].id,
  ].entries()) {
    const side = team === 0 ? 0 : 1;
    const basket = shops?.[side](offer, teamId) ?? [];
    for (const line of basket)
      steps.push(
        await mustExecute(
          game,
          { type: "select-inducement", teamId, ...line },
          side
        )
      );
    steps.push(
      await mustExecute(game, { type: "confirm-inducements", teamId }, side)
    );
  }
  return steps;
}

function studyShops(
  job: StudyJob,
  sides: StudySides
): [Shopper, Shopper] | null {
  if (job.inducements !== true) return null;
  return (
    sides.shops ?? [computerInducementPurchases, computerInducementPurchases]
  );
}

function withLeadingSteps(
  recording: MatchRecording,
  leading: RecordedStep[]
): MatchRecording {
  return {
    ...recording,
    steps: [...leading, ...recording.steps],
    findings: recording.findings.map((finding) => ({
      ...finding,
      step: finding.step + leading.length,
    })),
  };
}

function openingReceiver(
  recording: MatchRecording,
  team1Id: string
): { initialReceivingSide?: 0 | 1 } {
  const opening = recording.steps.find(
    (step) => step.command.type === "start-setup"
  );
  if (opening?.command.type !== "start-setup" || !opening.ok) return {};
  return {
    initialReceivingSide: opening.command.kickingTeamId === team1Id ? 1 : 0,
  };
}

function choices(recording: MatchRecording) {
  const both = emptyUsage();
  const sides = recording.telemetry ?? [];
  for (const side of sides) addUsage(both, side);
  return { offered: both.offered, selected: both.chosen };
}

const inLeague = (team: Team): Team => ({
  ...team,
  advancementMode: "advanced-league",
});

function studyGame(job: StudyJob, teams: [Team, Team]): HeadlessGame {
  const league = job.persistentInjuries ?? false;
  const game = new HeadlessGame({
    seed: job.seed,
    teams: league ? [inLeague(teams[0]), inLeague(teams[1])] : teams,
    startingPhase: GamePhase.SETUP,
    progressionEnabled: league,
    ...(league && { competition: true }),
    ...(job.format && { format: job.format }),
  });
  if (job.desperateMeasures) holdSimDesperateMeasures(game);
  return game;
}

async function prepareStudy<T>(job: StudyJob, sides: StudySides, observe: (game: HeadlessGame) => T) {
  const draft = job.format ? { gameType: job.format.gameType } : {};
  const side = (i: 0 | 1) =>
    stabilizeIds(
      sides.teams?.[i] ??
        createComputerTeamFromTemplate(job.templates[i], draft),
      `team${String(i + 1)}`
    );
  const team1 = side(0);
  const team2 = side(1);
  const game = studyGame(job, [team1, team2]);
  const participants = [[...team1.players], [...team2.players]];
  const initial = game.matchSave();
  const telemetry = observe(game);
  const freeAtStart =
    startingFreeInducements(job.format?.gameType ?? DEFAULT_GAME_TYPE).length >
    0;
  const shops = studyShops(job, sides);
  const bought =
    shops || freeAtStart ? await settleInducements(game, shops) : [];
  const coaches = sides.coaches ?? [makeCoach(job.coaches[0], []), makeCoach(job.coaches[1], [])];
  const spec: MatchSpec = {
    seed: job.seed,
    rosters: [team1.rosterName, team2.rosterName],
    coaches,
    game,
    opening: { save: initial, purchases: bought.map(({ command }) => command) },
    inducements: false,
    ...(job.receivingSide !== undefined && { kickingTeamId: job.receivingSide === 0 ? team2.id : team1.id }),
  };
  return { initial, telemetry, spec, bought, team1, participants };
}

export async function playUnitGame(job: StudyJob, sides: StudySides) {
  const { telemetry, spec } = await prepareStudy(job, sides, createLuckLedger);
  const { final, findings } = await runMatch({ ...spec, onNativeRolls: telemetry.onNativeRolls });
  return { completed: final.phase === GamePhase.GAME_OVER, score: final.score, findings, luck: telemetry.snapshot() };
}

export async function playStudyGame(
  job: StudyJob,
  out: string,
  sides: StudySides = {}
): Promise<StudyGame> {
  const started = Date.now();
  const { initial, telemetry, spec, bought, team1, participants } = await prepareStudy(job, sides, createTelemetry);
  let injuries: SimulationReport["injuries"];
  const played = await runMatch({
    ...spec,
    onNativeStudy(report) {
      telemetry.onNativeStudy(report);
      injuries = report.injuries;
    },
  });
  const losses = (p: Player): readonly string[] => injuries?.[p.id] ?? p.injuries;
  const recording = withLeadingSteps(played, bought);
  if (!recording.stats) throw new Error("Missing match statistics");
  const observed = { ...telemetry.snapshot(), ...choices(played) };

  if (sides.trace !== false) {
    mkdirSync(path.join(out, "traces"), { recursive: true });
    writeFileSync(
      path.join(out, "traces", `${job.id}.json.gz`),
      gzipSync(
        JSON.stringify({
          job,
          initial,
          recording,
          observations: observed,
          observationVersion: 2,
        })
      )
    );
  }
  return {
    ...job,
    ...observed,
    completed: recording.final.phase === GamePhase.GAME_OVER,
    score: recording.final.score,
    stats: recording.stats,
    findings: recording.findings,
    commands: recording.steps.length,
    ms: Date.now() - started,
    observationVersion: 2,
    ...openingReceiver(recording, team1.id),
    playerLosses: participants.map((players) => ({
      deaths: players.filter((p) => losses(p).includes(InjuryType.DEAD))
        .length,
      missNextGame: players.filter((p) =>
        losses(p).includes(InjuryType.MISS_NEXT_GAME)
      ).length,
    })),
  };
}
