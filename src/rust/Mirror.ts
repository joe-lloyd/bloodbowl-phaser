import type { FirstChanges, HostChanges, TeamChange } from "../boundary/rustHost";
import type { TurnManagerState } from "../game/managers/TurnManager";
import type { DecisionRequest } from "../types/decisions";
import { seatTeams, type Seating } from "../game/seating";
import { formatOf } from "../game/variants/activeMatch";
import { PITCH_LAYOUTS } from "../game/variants/pitchLayouts";
import type { MatchStats } from "../game/progression/MatchStats";
import type { SeatedTeams } from "../game/seating";
import type { PendingDecision } from "../headless/protocol";
import {
  deserializeGameState,
  type GameSnapshot,
  replaceFields,
} from "../headless/serialization";
import type { GameState } from "../types/GameState";
import type { Player } from "../types/Player";
import type { Team } from "../types/Team";

export class Mirror {
  readonly teams: SeatedTeams;
  readonly state: GameState;
  readonly seating: Seating;
  turnManager: TurnManagerState;
  decision: DecisionRequest | null = null;
  pending: PendingDecision | null;
  private resumeTurnEnd: (() => void) | undefined;
  private snapshot: GameSnapshot;
  private stats: MatchStats | null = null;

  constructor(options: { teams: SeatedTeams; first: FirstChanges; state?: GameState | undefined }) {
    const { teams, first } = options;
    this.teams = teams;
    this.seating = seatTeams(teams, PITCH_LAYOUTS[formatOf(first.state).venue]);
    this.turnManager = first.turnManager;
    this.pending = first.pending;
    this.changeTeams(first);
    this.snapshot = first.state;
    this.snapshot = this.merged({});
    const state = deserializeGameState(this.snapshot);
    this.state = options.state ? replaceFields(options.state, state) : state;
  }

  follow(stats: MatchStats, first: FirstChanges): void {
    this.stats = stats;
    stats.restoreState(first.matchStats);
  }

  playerById(id: unknown): Player | undefined {
    return this.everyone().find((player) => player.id === id);
  }

  teamById(id: unknown): Team | undefined {
    return this.teams.find((team) => team.id === id);
  }

  update(changes: HostChanges): void {
    this.changeTeams(changes);
    if (changes.state || changes.gone) {
      this.snapshot = this.merged(changes);
      replaceFields(this.state, deserializeGameState(this.snapshot));
    }
    if (changes.turnManager) this.turnManager = changes.turnManager;
    if (changes.matchStats) this.stats?.restoreState(changes.matchStats);
    if (changes.pending === undefined) return;
    this.pending = changes.pending;
    if (changes.pending) return;
    this.decision = null;
    const resume = this.resumeTurnEnd;
    this.resumeTurnEnd = undefined;
    if (resume) queueMicrotask(resume);
  }

  afterDecision(resume: () => void): void {
    this.resumeTurnEnd = resume;
  }

  private everyone(): Player[] {
    return this.teams.flatMap((team) => team.players);
  }

  private merged({ state = {}, gone = [] }: HostChanges): GameSnapshot {
    const merged = { ...this.snapshot, ...state };
    for (const key of gone) Reflect.deleteProperty(merged, key);
    merged.teams = this.teams.map(({ id, name, rerolls }) => ({
      id,
      name,
      rerolls,
      players: [],
    }));
    return merged;
  }

  private changeTeams({ teams = [], players = [] }: HostChanges): void {
    if (teams.length === 0 && players.length === 0) return;
    const known = new Map(this.everyone().map((player) => [player.id, player]));
    for (const record of players) {
      const player = known.get(record.id);
      known.set(record.id, player ? replaceFields(player, record) : record);
    }
    for (const change of teams) this.changeTeam(change, known);
  }

  private changeTeam(
    { playerIds, ...record }: TeamChange,
    known: ReadonlyMap<string, Player>
  ): void {
    const team = this.teamById(record.id);
    if (!team) return;
    const { players } = team;
    const seated = playerIds.flatMap((id) => known.get(id) ?? []);
    players.splice(0, players.length, ...seated);
    replaceFields(team, { ...record, players });
  }
}
