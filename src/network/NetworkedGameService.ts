import type { MoveReach } from "../game/validators/jumpReach";
import type { IGameService } from "../services/interfaces/IGameService";
import type { GameService } from "../services/GameService";
import type { GamePhase, GameState, SubPhase } from "../types/GameState";
import type { Player } from "../types/Player";
import type { Team } from "../types/Team";
import type { Seating } from "../game/seating";
import { MatchCommands, type CommandOptions } from "./MatchCommands";

export class NetworkedGameService extends MatchCommands implements IGameService {
  private readonly inner: GameService;

  constructor(options: CommandOptions & { inner: GameService }) {
    super({ ...options, currentKickoffStep: () => options.inner.getKickoffEventStep() });
    this.inner = options.inner;
  }

  getState(): GameState {
    return this.inner.getState();
  }
  getPhase(): GamePhase {
    return this.inner.getPhase();
  }
  getSubPhase(): SubPhase | undefined {
    return this.inner.getSubPhase();
  }
  getActiveTeamId(): string | null {
    return this.inner.getActiveTeamId();
  }
  getTurnNumber(teamId: string): number {
    return this.inner.getTurnNumber(teamId);
  }
  seedTurnCounts(turnNumber: number): void {
    this.inner.seedTurnCounts(turnNumber);
  }
  captureTurnManagerState() {
    return this.inner.captureTurnManagerState();
  }
  restoreTurnManagerState(
    snapshot: import("../game/managers/TurnManager").TurnManagerState
  ): void {
    this.inner.restoreTurnManagerState(snapshot);
  }
  resyncSetupFromTeams(): void {
    this.inner.resyncSetupFromTeams();
  }
  isTurnoverInProgress(): boolean {
    return this.inner.isTurnoverInProgress();
  }
  getPassController() {
    return this.inner.getPassController();
  }
  getCatchController() {
    return this.inner.getCatchController();
  }
  getBallMovementController() {
    return this.inner.getBallMovementController();
  }
  getDiceController() {
    return this.inner.getDiceController();
  }
  getInjuryController() {
    return this.inner.getInjuryController();
  }
  getFoulController() {
    return this.inner.getFoulController();
  }
  getFlowContext() {
    return this.inner.getFlowContext();
  }
  getDecisionService() {
    return this.inner.getDecisionService();
  }
  getRerollArbiter() {
    return this.inner.getRerollArbiter();
  }
  getInducementOffer() {
    return this.inner.getInducementOffer();
  }
  getLastSetupError(): string | null {
    return this.inner.getLastSetupError();
  }
  isSetupEligible(playerId: string): boolean {
    return this.inner.isSetupEligible(playerId);
  }
  getSetupZone(teamId: string) {
    return this.inner.getSetupZone(teamId);
  }
  isTouchbackPending(): boolean {
    return this.inner.isTouchbackPending();
  }
  isKickoffTableResolving(): boolean {
    return this.inner.isKickoffTableResolving();
  }
  isBlockAwaitingChoice(): boolean {
    return this.inner.isBlockAwaitingChoice();
  }
  canActivate(playerId: string): boolean {
    return this.inner.canActivate(playerId);
  }
  hasPlayerActed(playerId: string): boolean {
    return this.inner.hasPlayerActed(playerId);
  }
  canCoinFlip(): boolean {
    return this.inner.canCoinFlip();
  }
  getPlayerById(playerId: string): Player | undefined {
    return this.inner.getPlayerById(playerId);
  }
  getPlayerAt(x: number, y: number): Player | undefined {
    return this.inner.getPlayerAt(x, y);
  }
  getOpponents(teamId: string): Player[] {
    return this.inner.getOpponents(teamId);
  }
  getTeammates(playerId: string): Player[] {
    return this.inner.getTeammates(playerId);
  }
  hasUsedBlitzBlock(playerId: string): boolean {
    return this.inner.hasUsedBlitzBlock(playerId);
  }
  getTeam(teamId: string): Team | undefined {
    return this.inner.getTeam(teamId);
  }
  getTeams(): readonly Team[] {
    return this.inner.getTeams();
  }
  getSeating(): Seating {
    return this.inner.getSeating();
  }
  getMovementUsed(playerId: string): number {
    return this.inner.getMovementUsed(playerId);
  }
  getAvailableMovements(playerId: string, reach?: MoveReach) {
    return this.inner.getAvailableMovements(playerId, reach);
  }
  previewBlock(attackerId: string, defenderId: string): void {
    this.inner.previewBlock(attackerId, defenderId);
  }
  forceBlock(attackerId: string, defenderId: string): Promise<void> {
    return this.inner.forceBlock(attackerId, defenderId);
  }
  kickInTheAir(): Promise<void> | null {
    return this.inner.kickInTheAir();
  }

  commitInducements: IGameService["commitInducements"] = () => undefined;
  finishStabActivation: IGameService["finishStabActivation"] = () => Promise.resolve();
  chargeBlitzBlockSquare: IGameService["chargeBlitzBlockSquare"] = () => Promise.resolve(false);
  resumeKick: IGameService["resumeKick"] = () => Promise.resolve();
  rehearseKickoffEvent: IGameService["rehearseKickoffEvent"] = () => Promise.resolve();
  commitAction: IGameService["commitAction"] = () => undefined;
  startKickoff: IGameService["startKickoff"] = () => undefined;
  beginMatch: IGameService["beginMatch"] = () => undefined;
  startGame: IGameService["startGame"] = () => undefined;
  startTurn: IGameService["startTurn"] = () => undefined;
  triggerTurnover: IGameService["triggerTurnover"] = () => undefined;
  ballAndChainCollision: IGameService["ballAndChainCollision"] = () => Promise.resolve();
  endDrive: IGameService["endDrive"] = () => undefined;
  resetDriveState: IGameService["resetDriveState"] = () => undefined;
  rollKORecovery: IGameService["rollKORecovery"] = () => Promise.resolve();
  throwInBall: IGameService["throwInBall"] = () => Promise.resolve();
  placeBall: IGameService["placeBall"] = () => undefined;
}
