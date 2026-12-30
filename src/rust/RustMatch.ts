import {
  asEventData,
  loadRustHosts,
  readChanges,
  readEventData,
  readFirstChanges,
  readRustSave,
  type RustHost,
  type RustHosts,
} from "../boundary/rustHost";
import type { CompetitionContext } from "../competition/types";
import { watchDiceFlight } from "../game/presentation/diceFlight";
import { fixturePaysWinnings } from "../game/rules/winnings";
import type { SeatedTeams } from "../game/seating";
import type { GameType } from "../game/variants/gameTypes";
import type { Venue } from "../game/variants/pitchLayouts";
import { startingFormat } from "../game/variants/startingFormat";
import type { MatchSave } from "../headless/serialization";
import { EventBus, type GameEventMap } from "../services/EventBus";
import { ServiceContainer } from "../services/ServiceContainer";
import { GameEventNames } from "../types/events";
import type { DecisionRequest } from "../types/decisions";
import { GamePhase, SubPhase } from "../types/GameState";
import { ContainerBus } from "./ContainerBus";
import { Formations } from "./formations";
import type { HostEventBus } from "./HostEventBus";
import { Mirror } from "./Mirror";
import { revive } from "./revive";
import { RustGameService, type RunCommand } from "./RustGameService";

export interface RustMatchStart {
  teams: SeatedTeams;
  save?: MatchSave | undefined;
  seed?: number | undefined;
  progressionEnabled?: boolean | undefined;
  competitionContext?: CompetitionContext | undefined;
  gameType?: GameType | undefined;
  venue?: Venue | undefined;
  viewer?: { company: "local" | "computer" | "online"; teamId?: string };
  run?: ((match: RustMatch) => RunCommand) | undefined;
}

const EVENT_NAMES = new Set<string>(Object.values(GameEventNames));
const isEventName = (name: string): name is keyof GameEventMap => EVENT_NAMES.has(name);
const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);

function newMatch(start: RustMatchStart, seed: number): string {
  const { competitionContext: fixture, teams } = start;
  const { format } = startingFormat(
    fixture ? { gameType: fixture.gameType } : { gameType: start.gameType, venue: start.venue }
  );
  return JSON.stringify({
    teams,
    seed,
    ...format,
    startingPhase: GamePhase.SETUP,
    startingSubPhase: SubPhase.INTRO,
    paysWinnings: fixturePaysWinnings(fixture),
    competition: fixture !== undefined,
    knockout: fixture?.knockout === true,
    pregameInducements: teams.length === 2,
    progressionEnabled: start.progressionEnabled === true,
  });
}

function openHost(hosts: RustHosts, start: RustMatchStart, seed: number): RustHost {
  return start.save
    ? hosts.resume(JSON.stringify(start.save), newSeed())
    : hosts.fresh(newMatch(start, seed), newSeed());
}

export class RustMatch {
  readonly host: RustHost;
  readonly mirror: Mirror;
  readonly service: RustGameService;
  readonly teams: SeatedTeams;
  private readonly eventBus: HostEventBus;
  private readonly formations: Formations;
  private readonly stopWatchingDice: () => void;
  private readonly fixture: CompetitionContext | undefined;

  constructor(options: { hosts: RustHosts; start: RustMatchStart; eventBus: HostEventBus }) {
    const { hosts, start, eventBus } = options;
    const seed = start.seed ?? newSeed();
    this.eventBus = eventBus;
    this.teams = start.teams;
    this.fixture = start.save?.competition ?? start.competitionContext;
    this.host = openHost(hosts, start, seed);
    const first = readFirstChanges(this.host.changes() ?? "{}");
    this.mirror = new Mirror({ teams: start.teams, first, eventBus: new EventBus() });
    this.service = new RustGameService({
      host: this.host,
      mirror: this.mirror,
      eventBus,
      run: start.run?.(this),
    });
    const container = this.openContainer(start, seed);
    this.mirror.follow(container.matchStats, first);
    this.formations = new Formations(eventBus, this.service);
    const { company = "local", teamId } = start.viewer ?? {};
    this.host.setViewer(company, teamId);
    this.host.onEvent(this.tell);
    this.host.onRest(this.refresh);
    eventBus.connect(this.host, hosts.eventNames());
    this.stopWatchingDice = watchDiceFlight((flying) => this.host.diceFlight(flying));
  }

  private openContainer(start: RustMatchStart, seed: number): ServiceContainer {
    if (ServiceContainer.isInitialized()) ServiceContainer.reset();
    const bus = new ContainerBus(this.eventBus);
    const container = ServiceContainer.initialize({
      eventBus: bus,
      teams: this.teams,
      initialState: this.mirror.state,
      seed: start.save?.rng.initialSeed ?? seed,
      progressionEnabled:
        start.save?.matchStats.progressionEnabled ?? start.progressionEnabled ?? false,
      gameServiceFactory: () => this.service,
    });
    bus.open();
    return container;
  }

  readonly refresh = (): void => {
    const changes = this.host.changes();
    if (changes !== undefined) this.mirror.update(readChanges(changes));
  };

  private readonly tell = (name: string, text: string | undefined): void => {
    this.refresh();
    if (!isEventName(name)) return;
    const data = readEventData(text);
    if (name === GameEventNames.DecisionRequested)
      this.openDecision(asEventData(name, data));
    this.eventBus.tell(name, revive(name, data, this.mirror));
  };

  private openDecision(request: DecisionRequest): void {
    const decisions = this.mirror.service.getDecisionService();
    decisions.abandon();
    decisions.seed(request, () => undefined);
  }

  capture(): MatchSave {
    return {
      ...readRustSave(this.host.save(Date.now())),
      ...(this.fixture && { competition: this.fixture }),
    };
  }

  close(): void {
    this.stopWatchingDice();
    this.formations.dispose();
    this.eventBus.disconnect();
    this.host.destroy();
    if (ServiceContainer.isInitialized()) ServiceContainer.reset();
  }
}

export async function openRustMatch(
  start: RustMatchStart,
  eventBus: HostEventBus
): Promise<RustMatch> {
  return new RustMatch({ hosts: await loadRustHosts(), start, eventBus });
}
