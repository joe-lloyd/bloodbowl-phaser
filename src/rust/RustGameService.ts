import { readHostCommand, readMoves, readOffer, readReply, type RustHost } from "../boundary/rustHost";
import type { MoveReach } from "../game/validators/jumpReach";
import type { CommandResponse, HeadlessCommand, MoveStep } from "../headless/protocol";
import { serializeGameState } from "../headless/serialization";
import { NetworkedGameService } from "../network/NetworkedGameService";
import type { IEventBus } from "../services/EventBus";
import type { IGameService } from "../services/interfaces/IGameService";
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

export class RustGameService extends NetworkedGameService {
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
      inner: mirror.service,
      dispatch: run ?? ((command) => Promise.resolve(executeOn(host, mirror, command))),
      pendingDecision: () => mirror.pending,
      eventBus,
    });
    this.online = run !== undefined;
    if (run) host.onCommand((text) => { this.send(readHostCommand(text)); });
    this.host = host;
    this.mirror = mirror;
  }

  override beginMatch: IGameService["beginMatch"] = () => {
    if (!this.online) this.host.beginMatch();
  };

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
    void this.host.caughtUp().then(() => {
      const { turn } = this.mirror.state;
      if (turn.teamId === teamId && turn.turnNumber === turnNumber) super.endTurn();
    });
  }

  override isKickoffTableResolving(): boolean {
    const { kick, subPhase } = this.mirror.state;
    return kick?.stage === "event" && subPhase === "RESOLVE_KICKOFF" && !kick.resolution;
  }

  override canActivate(playerId: string): boolean {
    return this.host.canActivate(playerId);
  }

  override canCoinFlip(): boolean {
    return this.host.canCoinFlip();
  }

  override hasPlayerActed(playerId: string): boolean {
    return this.host.hasPlayerActed(playerId);
  }

  override hasUsedBlitzBlock(playerId: string): boolean {
    return this.host.hasUsedBlitzBlock(playerId);
  }

  override isSetupEligible(playerId: string): boolean {
    return this.host.setupEligible(playerId);
  }

  override getMovementUsed(playerId: string): number {
    return this.host.movementUsed(playerId);
  }

  override getAvailableMovements(playerId: string, reach: MoveReach = "walk") {
    return readMoves(this.host.availableMovements(playerId, reach));
  }

  override getInducementOffer() {
    return readOffer(this.host.inducementOffer());
  }

  override previewBlock(attackerId: string, defenderId: string): void {
    this.host.previewBlock(attackerId, defenderId);
  }

  override isBlockAwaitingChoice(): boolean {
    return CHOSEN_ON_THE_PITCH.has(this.mirror.pending?.type ?? "");
  }

  override kickInTheAir(): Promise<void> | null {
    const { kick } = this.mirror.state;
    return kick && kick.stage !== "landed" ? this.host.caughtUp() : null;
  }

  override isTurnoverInProgress(): boolean {
    return this.mirror.service.captureTurnManagerState().turnoverInProgress;
  }
}
