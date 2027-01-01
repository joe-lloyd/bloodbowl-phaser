import { readActionMenu } from "../boundary/actionMenu";
import {
  asEventData,
  readChanges,
  readEventData,
  readFirstChanges,
  readRustSave,
  type RustHost,
  type RustHosts,
} from "../boundary/rustHost";
import type { CompetitionContext } from "../competition/types";
import type { GamePosition } from "../network/LockstepSession";
import { seatPlanOf } from "../network/seatPlan";
import { activateStateFormat, DEATHBOWL_FORMAT } from "../game/variants/activeMatch";
import { watchDiceFlight } from "../game/presentation/diceFlight";
import type { Weather } from "../game/rules/weather";
import { fixturePaysWinnings } from "../game/rules/winnings";
import type { SeatedTeams } from "../game/seating";
import type { GameType } from "../game/variants/gameTypes";
import type { Venue } from "../game/variants/pitchLayouts";
import { seededRandom, startingFormat } from "../game/variants/startingFormat";
import type { MatchSave } from "../headless/serialization";
import type { Difficulty } from "../game/difficulty";
import { isEventName } from "../services/eventNames";
import { MatchRegistry, type MatchServices } from "../services/MatchServices";
import { MatchStats } from "../game/progression/MatchStats";
import { installBrowserTestBridge } from "../testing/browserBridge";
import { GameEventNames } from "../types/events";
import { GamePhase, type GameState, SubPhase } from "../types/GameState";
import { ContainerBus } from "./ContainerBus";
import { Formations } from "./formations";
import type { HostEventBus } from "./HostEventBus";
import { Mirror } from "./Mirror";
import { revive } from "./revive";
import { RustGameService, type RunCommand } from "./RustGameService";

import type { Scenario } from "../types/Scenario";

export interface RustMatchStart {
  lab?: {
    canvas?: HTMLCanvasElement;
    scenario?: Scenario | undefined;
    expectedOutcome?: string | undefined;
    rehearsal?: string;
    competition?: boolean;
  };
  teams: SeatedTeams;
  save?: MatchSave | undefined;
  onlineSave?: GamePosition | undefined;
  seed?: number | undefined;
  startingScore?: Readonly<Record<string, number>> | undefined;
  forecast?: Weather | undefined;
  keepsFullTime?: boolean;
  scriptedState?: GameState | undefined;
  progressionEnabled?: boolean | undefined;
  competitionContext?: CompetitionContext | undefined;
  gameType?: GameType | undefined;
  venue?: Venue | undefined;
  viewer?: { company: "local" | "computer" | "online"; teamId?: string };
  computer?: { humanTeamId: string; difficulty: Difficulty } | undefined;
  run?: ((match: RustMatch) => RunCommand) | undefined;
}

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);

function openingPhase({ lab }: RustMatchStart) {
  return lab
    ? { startingPhase: GamePhase.SANDBOX_IDLE, scenario: lab.scenario }
    : { startingPhase: GamePhase.SETUP, startingSubPhase: SubPhase.INTRO };
}

export function newMatch(start: RustMatchStart, seed: number): string {
  const { competitionContext: fixture, teams } = start;
  const { format } = startingFormat(
    fixture ? { gameType: fixture.gameType } : { gameType: start.gameType, venue: start.venue },
    start.viewer?.company === "online" ? seededRandom(seed) : undefined
  );
  return JSON.stringify({
    teams,
    seed,
    ...(teams.length === 4 ? DEATHBOWL_FORMAT : format),
    startingScore: start.startingScore,
    forecast: start.forecast,
    ...openingPhase(start),
    paysWinnings: fixturePaysWinnings(fixture),
    competition: fixture !== undefined || start.lab?.competition === true,
    knockout: fixture?.knockout === true,
    pregameInducements: !start.lab && teams.length === 2,
    progressionEnabled: start.progressionEnabled === true,
  });
}

export interface Opening {
  kind: "fresh" | "resume";
  text: string;
}

function openingOf(start: RustMatchStart, seed: number): Opening {
  const save = start.save ?? start.onlineSave;
  return save
    ? { kind: "resume", text: JSON.stringify(save) }
    : { kind: "fresh", text: newMatch(start, seed) };
}

export class RustMatch {
  readonly start: RustMatchStart;
  readonly seed: number;
  readonly host: RustHost;
  readonly mirror: Mirror;
  readonly service: RustGameService;
  readonly teams: SeatedTeams;
  readonly opening: Opening;
  readonly eventBus: HostEventBus;
  private readonly formations: Formations;
  private readonly stopWatchingDice: () => void;
  private readonly fixture: CompetitionContext | undefined;
  private readonly computer: RustMatchStart["computer"];

  constructor(options: { hosts: RustHosts; start: RustMatchStart; eventBus: HostEventBus }) {
    const { hosts, start, eventBus } = options;
    this.start = start;
    this.seed = start.save?.rng.initialSeed ?? start.onlineSave?.rng.initialSeed ?? start.seed ?? (Number(new URLSearchParams(location.search).get("seed")) || newSeed());
    this.eventBus = eventBus;
    this.teams = start.teams;
    this.computer = start.computer;
    this.fixture = start.save?.competition ?? start.competitionContext;
    this.opening = openingOf(start, this.seed);
    this.host = hosts[this.opening.kind](this.opening.text, newSeed());
    const first = readFirstChanges(this.host.changes() ?? "{}");
    this.mirror = new Mirror({ teams: start.teams, first, state: start.scriptedState });
    this.service = new RustGameService({
      host: this.host,
      mirror: this.mirror,
      eventBus,
      run: start.run?.(this),
    });
    const container = this.openContainer(start);
    this.mirror.follow(container.matchStats, first);
    this.formations = new Formations(eventBus, this.service);
    this.setViewer(start);
    this.host.onEvent(this.tell);
    this.host.onRest((changes) => {
      const wasChoosing = this.mirror.pending?.type === "kickoff-event";
      this.refresh(changes);
      if (wasChoosing || this.mirror.pending?.type === "kickoff-event") {
        this.eventBus.tell(GameEventNames.KickoffEventStepChanged, undefined);
      }
    });
    eventBus.connect(this.host, hosts.eventNames());
    this.stopWatchingDice = watchDiceFlight((flying) => this.host.diceFlight(flying));
  }

  private setViewer(start: RustMatchStart): void {
    const { company = "local", teamId } = start.viewer ?? {};
    if (start.computer) this.host.setViewer("computer", start.computer.humanTeamId);
    else this.host.setViewer(start.lab ? "practice" : company, teamId);
  }

  private openContainer(start: RustMatchStart): MatchServices {
    MatchRegistry.reset();
    activateStateFormat(this.mirror.state);
    const bus = new ContainerBus(this.eventBus);
    const progression = start.save?.matchStats.progressionEnabled ?? start.progressionEnabled ?? false;
    const matchStats = new MatchStats(bus, this.teams, progression);
    bus.open();
    const { host, eventBus, teams } = this;
    installBrowserTestBridge({ eventBus, teams, host });
    return MatchRegistry.bind({
      eventBus: bus,
      gameService: this.service,
      actionMenu: ({ player }) => readActionMenu(host.actionMenu(player.id)),
      rngService: { getInitialSeed: () => this.seed, rollDie: (sides) => host.rollAward(sides) },
      matchStats,
      whenIdle: () => host.caughtUp(),
      rerolls: {
        nextTeamReroll: (team) => host.nextTeamReroll(team) ?? null,
        teamRerollsLeftFor: (team) => host.teamRerollsLeftFor(team),
      },
    });
  }

  private readonly refresh = (changes: string | undefined): void => {
    if (changes !== undefined) this.mirror.update(readChanges(changes));
  };

  private readonly tell = (name: string, text: string | undefined, changes: string | undefined): void => {
    this.refresh(changes);
    if (!isEventName(name)) return;
    const data = readEventData(text);
    if (name === GameEventNames.DecisionRequested)
      this.mirror.decision = asEventData(name, data);
    this.eventBus.tell(name, revive(name, data, this.mirror));
  };

  capture(): MatchSave {
    return {
      ...readRustSave(this.host.save(Date.now())),
      ...(this.fixture && { competition: this.fixture }),
      ...(this.computer && {
        computer: seatPlanOf(this.teams, this.computer.humanTeamId, this.computer.difficulty),
      }),
    };
  }

  close(): void {
    this.stopWatchingDice();
    this.formations.dispose();
    this.eventBus.disconnect();
    this.host.destroy();
    if (MatchRegistry.isInitialized() && MatchRegistry.getInstance().gameService === this.service)
      MatchRegistry.reset();
  }
}
