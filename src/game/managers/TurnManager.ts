import { possessive } from "../possessive";
import {
  hasPendingMoments,
  whenMomentsComplete,
} from "../presentation/momentQueue";
import { realTimeDelay } from "../core/GameFlowManager";
import { activeRules } from "../variants/activeMatch";
import { type IEventBus } from "../../services/EventBus";
import {
  type GameState,
  GamePhase,
  SubPhase,
} from "@/types/GameState";
import { type Team } from "@/types/Team";
import { PlayerStatus } from "@/types/Player";
import { ActivationValidator } from "../validators/ActivationValidator";
import { type AllEvents, GameEventNames } from "../../types/events";
import { kickoffTurnOf } from "../kickoff/kickRecord";
import {
  closedKickoffTurn,
  isTurnRunning,
  type KickoffTurnStart,
  openedKickoffTurn,
  unspentTurn,
} from "../kickoff/kickoffTurn";
import type { KickoffEvent } from "../kickoff/kickoffEvents";
import {
  everyone,
  pairSeating,
  pairTeams,
  playOrderAfter,
  type Rotation,
  type Seating,
  seatOf,
  teamsOf,
} from "../seating";

export interface TurnManagerState {
  turnCounts: Record<string, number>;
  driveKickingTeamId: string | null;
  firstHalfKickingTeamId: string | null;
  turnoverInProgress: boolean;

  stunnedAtTurnStart?: string[];
  rotation?: Rotation;
}

interface TurnCallbacks {
  onPhaseChanged: (phase: GamePhase, subPhase?: SubPhase) => void;

  halfOver: () => void;

  onTurnEnding?: (endingTeamId: string) => void;

  betweenTurns?: (endingTeamId: string) => Promise<void> | null;

  onKickoffTurnEnded?: (event: KickoffEvent, teamId: string) => void;

  whenSettled: () => Promise<boolean>;
}

const activatePlayers = (team: Team) => {
  for (const p of team.players) {
    if (p.gridPosition && p.status === PlayerStatus.RESERVE) {
      p.status = PlayerStatus.ACTIVE;
    } else if (!p.status) {
      p.status = PlayerStatus.RESERVE;
    }
  }
};

const stunnedOnPitch = (team: Team) =>
  team.players.filter((p) => p.status === PlayerStatus.STUNNED && p.gridPosition);

export class TurnManager {
  private handoverPending = false;

  private betweenTurnsActive = false;
  private maxTurns = activeRules().turnsPerHalf;
  private turnCounts: Record<string, number> = {};
  private driveKickingTeamId: string | null = null;
  private firstHalfKickingTeamId: string | null = null;
  private turnoverInProgress = false;
  private rotation: Rotation = 1;

  private stunnedAtTurnStart: string[] = [];
  private activationValidator: ActivationValidator = new ActivationValidator();

  private eventBus: IEventBus;
  private state: GameState;
  private seating: Seating;
  private callbacks: TurnCallbacks;
  private delay: import("../core/GameFlowManager").DelayProvider;
  constructor(
    eventBus: IEventBus,
    state: GameState,
    seating: Seating,
    callbacks: TurnCallbacks,
    delay: import("../core/GameFlowManager").DelayProvider = realTimeDelay
  ) {
    this.eventBus = eventBus;
    this.state = state;
    this.seating = seating;
    this.callbacks = callbacks;
    this.delay = delay;
    this.seedTurnCounts(0);
  }

  public seedTurnCounts(turnNumber: number): void {
    for (const team of teamsOf(this.seating))
      this.turnCounts[team.id] = turnNumber;
  }

  public captureState(): TurnManagerState {
    return {
      turnCounts: { ...this.turnCounts },
      driveKickingTeamId: this.driveKickingTeamId,
      firstHalfKickingTeamId: this.firstHalfKickingTeamId,
      turnoverInProgress: this.turnoverInProgress,
      stunnedAtTurnStart: [...this.stunnedAtTurnStart],
      ...(this.rotation !== 1 && { rotation: this.rotation }),
    };
  }

  public restoreState(snapshot: TurnManagerState): void {
    this.turnCounts = Object.fromEntries(
      teamsOf(this.seating).map(({ id }) => [id, snapshot.turnCounts[id] ?? 0])
    );
    this.driveKickingTeamId = snapshot.driveKickingTeamId;
    this.firstHalfKickingTeamId = snapshot.firstHalfKickingTeamId;
    this.turnoverInProgress = snapshot.turnoverInProgress;
    this.stunnedAtTurnStart = [...(snapshot.stunnedAtTurnStart ?? [])];
    this.rotation = snapshot.rotation ?? 1;
    this.turnSavedStunnedOver();
  }

  private turnSavedStunnedOver(): void {
    if (this.state.phase !== GamePhase.PLAY) return;
    const { activatedPlayerIds } = this.state.turn;
    for (const player of everyone(this.seating)) {
      if (!this.stunnedAtTurnStart.includes(player.id) || activatedPlayerIds.has(player.id)) continue;
      if (player.status !== PlayerStatus.STUNNED) continue;
      player.status = PlayerStatus.PRONE;
      activatedPlayerIds.add(player.id);
    }
  }

  public hasTurnedOver(playerId: string): boolean {
    return this.stunnedAtTurnStart.includes(playerId);
  }

  public startGame(kickingTeamId: string): void {
    this.state.phase = GamePhase.PLAY;
    this.driveKickingTeamId = kickingTeamId;
    if (!this.firstHalfKickingTeamId) {
      this.firstHalfKickingTeamId = kickingTeamId;
    }

    const receivingTeamId = this.pairRivalOf(kickingTeamId).id;

    this.state.subPhase = SubPhase.TURN_RECEIVING;
    this.state.activeTeamId = receivingTeamId;

    for (const team of teamsOf(this.seating)) activatePlayers(team);

    this.startTurn(receivingTeamId);
    this.callbacks.onPhaseChanged(GamePhase.PLAY, this.state.subPhase);
  }

  public beginHalf(first: string, rotation: Rotation): void {
    this.rotation = rotation;
    this.state.subPhase = SubPhase.TURN_RECEIVING;
    for (const team of teamsOf(this.seating)) activatePlayers(team);
    this.startTurn(first);
  }

  public startTurn(teamId: string): void {
    this.state.phase = GamePhase.PLAY;
    this.state.activeTeamId = teamId;

    this.turnoverInProgress = false;
    this.state.activePlayer = null;

    if (this.driveKickingTeamId) {
      this.state.subPhase =
        teamId === this.driveKickingTeamId
          ? SubPhase.TURN_KICKING
          : SubPhase.TURN_RECEIVING;
    }

    this.callbacks.onPhaseChanged(GamePhase.PLAY, this.state.subPhase);

    this.turnCounts[teamId] = (this.turnCounts[teamId] || 0) + 1;
    const currentTurn = this.turnCounts[teamId];

    const activeTeam = seatOf(this.seating, teamId).team;
    this.stunnedAtTurnStart = stunnedOnPitch(activeTeam).map(({ id }) => id);
    this.state.turn = {
      ...unspentTurn(this.state.turn),
      teamId,
      turnNumber: currentTurn,
      activatedPlayerIds: new Set(this.stunnedAtTurnStart),
    };

    this.eventBus.emit(GameEventNames.TurnStarted, this.state.turn);

    for (const player of stunnedOnPitch(activeTeam)) {
      player.status = PlayerStatus.PRONE;
      this.eventBus.emit(GameEventNames.PlayerStatusChanged, player);
    }

    this.announceTurnStart(activeTeam.name, currentTurn);
  }

  public startKickoffTurn(start: KickoffTurnStart): boolean {
    const players = everyone(this.seating);
    const opened = openedKickoffTurn(this.state, start, players);
    if (!opened || !this.state.kick) return false;
    this.turnoverInProgress = false;
    this.state.activePlayer = null;
    this.state.activeTeamId = start.teamId;
    this.state.turn = opened.turn;
    this.state.kick.step = opened.step;
    this.eventBus.emit(GameEventNames.KickoffTurnStarted, {
      event: start.event,
      teamId: start.teamId,
    });
    return true;
  }

  public closeKickoffTurn(): void {
    const kickoff = kickoffTurnOf(this.state);
    if (!kickoff || !this.state.kick) return;
    this.state.kick.step = null;
    this.turnoverInProgress = false;
    this.state.activePlayer = null;
    this.state.activeTeamId = kickoff.resume.activeTeamId;
    this.state.turn = closedKickoffTurn(this.state.turn, kickoff);
    this.eventBus.emit(GameEventNames.KickoffTurnEnded, {
      event: kickoff.event,
    });
  }

  private announceTurnStart(teamName: string, turnNumber: number): void {
    this.eventBus.emit(GameEventNames.UI_Announce, {
      kind: "turn-started",
      headline: `${possessive(teamName)} Turn`,
      subtitle: `Turn ${String(turnNumber)}`,
    });
  }

  public endTurn(): void {
    if (this.handoverPending || this.turnoverInProgress) return;

    if (hasPendingMoments(this.eventBus)) {
      this.handoverPending = true;
      const turn = this.state.turn;
      void whenMomentsComplete(this.eventBus).then(() => {
        this.handoverPending = false;
        if (this.state.turn === turn && isTurnRunning(this.state))
          this.endTurn();
      });
      return;
    }
    const kickoff = kickoffTurnOf(this.state);
    if (kickoff) {
      const { teamId } = this.state.turn;
      this.closeKickoffTurn();
      this.callbacks.onKickoffTurnEnded?.(kickoff.event, teamId);
      return;
    }
    const currentTeamId = this.state.activeTeamId;
    if (!currentTeamId) return;

    this.stunnedAtTurnStart = [];
    this.eventBus.emit(GameEventNames.TurnEnded, { teamId: currentTeamId });

    this.callbacks.onTurnEnding?.(currentTeamId);

    const between = this.callbacks.betweenTurns?.(currentTeamId);
    if (between) {
      this.handoverPending = true;
      this.betweenTurnsActive = true;
      const turn = this.state.turn;
      void between.then(() => {
        this.handoverPending = false;
        this.betweenTurnsActive = false;
        if (this.state.turn === turn && this.state.phase === GamePhase.PLAY)
          this.beginNextTurn(currentTeamId);
      });
      return;
    }
    this.beginNextTurn(currentTeamId);
  }

  private beginNextTurn(currentTeamId: string): void {
    const next = playOrderAfter(
      this.seating,
      currentTeamId,
      this.rotation
    ).find((team) => (this.turnCounts[team.id] ?? 0) < this.maxTurns);
    if (!next) {
      this.callbacks.halfOver();
      return;
    }

    this.startTurn(next.id);
  }

  public skipNextTurn(teamId: string): void {
    this.turnCounts[teamId] = Math.min(
      this.maxTurns,
      (this.turnCounts[teamId] ?? 0) + 1
    );
  }

  public isHalfExhausted(): boolean {
    return teamsOf(this.seating).every(
      (team) => (this.turnCounts[team.id] ?? 0) >= this.maxTurns
    );
  }

  public finishActivation(playerId: string): void {
    if (!isTurnRunning(this.state)) return;

    if (!this.state.turn.activatedPlayerIds.has(playerId)) {
      this.state.turn.activatedPlayerIds.add(playerId);
      this.eventBus.emit(GameEventNames.PlayerActivated, playerId);
    }
    const { endsAfterActivation } = this.state.turn;
    if (!endsAfterActivation && this.someoneCanAct()) return;
    const turn = this.state.turn;
    const pause = endsAfterActivation ? Promise.resolve() : this.delay(500);
    void Promise.all([pause, this.callbacks.whenSettled()]).then(
      ([, settled]) => {
        if (settled && this.state.turn === turn && isTurnRunning(this.state))
          this.endTurn();
      }
    );
  }

  private someoneCanAct(): boolean {
    const activeTeam = this.activeTeam();
    return (
      !activeTeam ||
      this.activationValidator.hasAvailablePlayers(activeTeam, this.state.turn)
    );
  }

  public checkTurnover(
    reason: string
  ): AllEvents[typeof GameEventNames.UI_Turnover] | null {
    if (this.betweenTurnsActive) return null;
    if (this.turnoverInProgress) {
      console.log(
        `[TurnManager] Turnover already latched; ignoring: ${reason}`
      );
      return null;
    }
    this.turnoverInProgress = true;

    const player = everyone(this.seating).find(
      (candidate) => candidate.id === this.state.activePlayer?.id
    );
    const who = player?.playerName ?? this.activeTeamName();
    const activeTeamId = this.state.activeTeamId;
    this.eventBus.emit(GameEventNames.UI_LogEntry, {
      category: "action",
      headline: "TURNOVER",
      detail: `${who}: ${reason}`,
      ...(activeTeamId != null && { teamId: activeTeamId }),
    });
    this.eventBus.emit(GameEventNames.Turnover, {
      teamId: this.state.activeTeamId || "",
    });
    return {
      teamId: this.state.activeTeamId || "",
      reason,
      ...(player && { playerName: player.playerName }),
    };
  }

  public completeTurnover(): void {
    if (!this.turnoverInProgress) return;
    this.turnoverInProgress = false;

    if (!isTurnRunning(this.state)) return;
    this.endTurn();
  }

  public isTurnoverInProgress(): boolean {
    return this.turnoverInProgress;
  }

  public getTurnNumber(teamId: string): number {
    return this.turnCounts[teamId] || 0;
  }

  public turnsLeft(teamId: string): number {
    return Math.max(0, this.maxTurns - this.getTurnNumber(teamId));
  }

  public moveTurnMarkers(delta: number): void {
    for (const { id: teamId } of teamsOf(this.seating)) {
      const current = this.turnCounts[teamId] || 0;
      this.turnCounts[teamId] = Math.max(
        0,
        Math.min(this.maxTurns, current + delta)
      );
    }
  }

  public reset(): void {
    this.turnCounts = {};
    this.seedTurnCounts(0);
    this.driveKickingTeamId = null;
  }

  private activeTeam(): Team | undefined {
    return teamsOf(this.seating).find(
      (team) => team.id === this.state.activeTeamId
    );
  }

  private activeTeamName(): string {
    return this.activeTeam()?.name ?? "";
  }

  private pairRivalOf(teamId: string | null): Team {
    const [home, away] = pairTeams(pairSeating(this.seating));
    return teamId === home.id ? away : home;
  }

  public hasGameStarted(): boolean {
    return this.firstHalfKickingTeamId !== null;
  }

  public firstHalfKicker(): string | null {
    return this.firstHalfKickingTeamId;
  }

  public getDriveKickingTeamId(): string | null {
    return this.driveKickingTeamId;
  }

  public setDriveKickingTeam(teamId: string): void {
    this.driveKickingTeamId = teamId;
  }
}
