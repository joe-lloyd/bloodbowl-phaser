import { readHostCommand, readMoves, readOffer, readReply, type RustHost } from "../boundary/rustHost";
import type { Player } from "../types/Player";
import type { SkillType } from "../types/Skills";
import type { MoveReach } from "../game/validators/jumpReach";
import type { CommandResponse, HeadlessCommand, MoveStep } from "../headless/protocol";
import { serializeGameState } from "../headless/serialization";
import { MatchCommands } from "../network/MatchCommands";
import { opponentsOf, playerAt, teammatesOf } from "../game/seating";
import type { IEventBus } from "../services/EventBus";
import type { MatchView } from "../services/MatchServices";
import type { RuleService } from "../game/rules-lab/types";
import type { OwnershipView } from "../network/OwnershipGate";
import type { FormationPosition, SetupFormationResult } from "../types/SetupTypes";
import type { Mirror } from "./Mirror";

export type RunCommand = (command: HeadlessCommand) => Promise<CommandResponse>;

const CHOSEN_ON_THE_PITCH = new Set(["block-dice", "push-direction", "follow-up"]);

export function executeOn(host: RustHost, mirror: Mirror, command: HeadlessCommand): CommandResponse {
  const { ok, reason } = readReply(host.execute(JSON.stringify(command)));
  return {
    ok,
    ...(reason !== undefined && { reason }),
    events: [],
    get snapshot() {
      return serializeGameState(mirror.state, mirror.teams);
    },
    pendingDecision: mirror.pending,
  };
}

export class RustGameService extends MatchCommands implements MatchView, RuleService, OwnershipView {
  private readonly host: RustHost;
  private readonly online: boolean;
  private readonly mirror: Mirror;

  constructor(options: {
    host: RustHost;
    mirror: Mirror;
    eventBus: IEventBus;
    run?: RunCommand | undefined;
  }) {
    const { host, mirror, eventBus, run } = options;
    super({
      dispatch: run ?? ((command) => Promise.resolve(executeOn(host, mirror, command))),
      pendingDecision: () => mirror.pending,
      eventBus,
    });
    this.online = run !== undefined;
    if (run) host.onCommand((text) => { this.send(readHostCommand(text)); });
    this.host = host;
    this.mirror = mirror;
  }

  getState() {
    return this.mirror.state;
  }

  getPhase() {
    return this.mirror.state.phase;
  }

  getSubPhase() {
    return this.mirror.state.subPhase;
  }

  getActiveTeamId() {
    return this.mirror.state.activeTeamId;
  }

  getTurnNumber(teamId: string): number {
    return this.mirror.turnManager.turnCounts[teamId] ?? 0;
  }

  getSeating() {
    return this.mirror.seating;
  }

  getTeams() {
    return this.mirror.teams;
  }

  getTeam(teamId: string) {
    return this.mirror.teamById(teamId);
  }

  getPlayerById(id: string) {
    return this.mirror.playerById(id);
  }

  getPlayerAt(x: number, y: number) {
    return playerAt(this.mirror.seating, { x, y });
  }

  getOpponents(teamId: string) {
    return opponentsOf(this.mirror.seating, teamId);
  }

  getTeammates(id: string) {
    return teammatesOf(this.mirror.seating, id);
  }

  getRerollArbiter() {
    return {
      onceAvailable: (player: Player, skill: SkillType) => this.host.onceAvailable(player.id, skill),
    };
  }

  getDecisionService() {
    return { pending: () => this.mirror.decision };
  }

  isKickUnderWay(): boolean {
    return this.mirror.state.kick !== undefined;
  }

  override async movePlayer(playerId: string, path: MoveStep[]): Promise<void> {
    await super.movePlayer(playerId, path);
    await this.host.caughtUp();
  }

  override tossCoin(): string {
    if (this.online) return super.tossCoin();
    const winner = this.host.tossCoin();
    if (winner === undefined) throw new Error("The match cannot toss a coin now");
    return winner;
  }

  override applySetupFormation(
    teamId: string,
    formation: FormationPosition[]
  ): SetupFormationResult {
    const players = this.mirror.teamById(teamId)?.players ?? [];
    const eligible = players.filter(({ id }) => this.isSetupEligible(id));
    const seated = formation.map((position, index) => {
      const named = players.find(({ id }) => id === position.playerId);
      const listed = players[Number.parseInt(position.playerId, 10)];
      const player = named ?? listed ?? eligible[index] ?? players[0];
      return { ...position, playerId: player?.id ?? position.playerId };
    });
    return super.applySetupFormation(teamId, seated);
  }

  override endTurn(): void {
    const { teamId, turnNumber } = this.mirror.state.turn;
    const finish = async (): Promise<void> => {
      await this.host.caughtUp();
      const { turn } = this.mirror.state;
      if (turn.teamId !== teamId || turn.turnNumber !== turnNumber) return;
      if (this.mirror.pending) this.mirror.afterDecision(() => { void finish(); });
      else super.endTurn();
    };
    void finish();
  }

  isKickoffTableResolving(): boolean {
    const { kick, subPhase } = this.mirror.state;
    return kick?.stage === "event" && subPhase === "RESOLVE_KICKOFF" && !kick.resolution;
  }

  canActivate(playerId: string): boolean {
    return this.host.canActivate(playerId);
  }

  canCoinFlip(): boolean {
    return this.host.canCoinFlip();
  }

  hasPlayerActed(playerId: string): boolean {
    return this.host.hasPlayerActed(playerId);
  }

  hasUsedBlitzBlock(playerId: string): boolean {
    return this.host.hasUsedBlitzBlock(playerId);
  }

  isSetupEligible(playerId: string): boolean {
    return this.host.setupEligible(playerId);
  }

  getMovementUsed(playerId: string): number {
    return this.host.movementUsed(playerId);
  }

  getAvailableMovements(playerId: string, reach: MoveReach = "walk") {
    return readMoves(this.host.availableMovements(playerId, reach));
  }

  getInducementOffer() {
    return readOffer(this.host.inducementOffer());
  }

  previewBlock(attackerId: string, defenderId: string): void {
    this.host.previewBlock(attackerId, defenderId);
  }

  isBlockAwaitingChoice(): boolean {
    return CHOSEN_ON_THE_PITCH.has(this.mirror.pending?.type ?? "");
  }

  kickInTheAir(): Promise<void> | null {
    const { kick } = this.mirror.state;
    return kick && kick.stage !== "landed" ? this.host.caughtUp() : null;
  }

  isTurnoverInProgress(): boolean {
    return this.mirror.turnManager.turnoverInProgress;
  }
}
