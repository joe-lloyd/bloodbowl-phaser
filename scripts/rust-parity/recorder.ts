import fs from "node:fs";
import { gzipSync } from "node:zlib";
import { z } from "zod";
import { matchSaveSchema } from "../../src/boundary/schemas/MatchSave";
import { canonical, fnv1a, stateChecksum } from "../../src/headless/checksum";
import { HeadlessGame, tick } from "../../src/headless/HeadlessGame";
import type { MatchSave } from "../../src/headless/serialization";
import { restoreEngine } from "../../src/network/LockstepSession";
import { applyScenario } from "../../src/game/applyScenario";
import { getDriveEffects } from "../../src/game/kickoff/driveEffects";
import type { KickoffEvent } from "../../src/game/kickoff/kickoffEvents";
import { readOnlineState } from "../../src/boundary/rustHost";
import { parseJson } from "../../src/boundary/json";
import { inducementInventoryEntrySchema } from "../../src/boundary/schemas/InducementInventoryEntry";
import { kickoffEventSchema } from "../../src/boundary/schemas/KickoffEvent";
import { activateStateFormat, formatOf, withMatchFormat } from "../../src/game/variants/activeMatch";
import type { MatchType } from "../../src/game/variants/gameTypes";
import type { Venue } from "../../src/game/variants/pitchLayouts";
import type { Weather } from "../../src/game/rules/weather";
import { seatedTeams } from "../../src/game/seating";
import { GameService } from "../../src/services/GameService";
import { buildSeventsInducementProfile, type InducementInventoryEntry } from "../../src/types/Inducements";
import type { GamePhase, GameState, SubPhase } from "../../src/types/GameState";
import type { Scenario } from "../../src/types/Scenario";
import type { Team } from "../../src/types/Team";

export interface Start {
  teams: Team[];
  seed: number;
  startingPhase: GamePhase;
  startingSubPhase?: SubPhase;
  gameType?: MatchType;
  venue?: Venue;
  scenario?: Scenario;
  weather?: Weather;
  forecast?: Weather;
  knockout?: boolean;
  paysWinnings?: boolean;
  competition?: boolean;
  pregameInducements?: boolean;
  progressionEnabled?: boolean;
}

const untouchedMatchSaveSchema = z.custom<MatchSave>((value) => matchSaveSchema.safeParse(value).success);

type Question = "formation" | "path" | "legal" | "summary";

type Deed = "begin" | "hold" | "rehearse" | "dice" | "reload" | "load" | "resync" | "spp" | Question;

export interface DecisionLine {
  team: string;
  count: number;
  sum: string;
  index: number;
  drawn: number;
  note?: string;
  candidates?: unknown;
}

export interface Entry {
  do?: Deed;
  c: unknown;
  d?: DecisionLine;
}

interface SentEvent {
  name: string;
  data?: unknown;
}

interface Played {
  game: HeadlessGame;
  refusal?: string | undefined;
}

const QUIET = 20;
const QUIET_AFTER_COMMAND = 4;

export async function settle(ticks = QUIET_AFTER_COMMAND): Promise<void> {
  for (let i = 0; i < ticks; i++) await tick();
}

function scenarioIn(start: Start, scenario: Scenario): GameState {
  const [home, away] = seatedTeams(start.teams);
  if (start.gameType === undefined || start.venue === undefined) return applyScenario(scenario, home, away);
  const format = formatOf(start);
  return { ...withMatchFormat(format, () => applyScenario(scenario, home, away)), ...format };
}

function scenarioState(start: Start, scenario: Scenario): GameState {
  const state = scenarioIn(start, scenario);
  getDriveEffects(state);
  return state;
}

function openingState(start: Start): GameState {
  if (start.scenario) return scenarioState(start, start.scenario);
  const { teams, startingPhase, startingSubPhase, gameType, venue } = start;
  return GameService.createMatchState({
    teams,
    startingPhase,
    ...(startingSubPhase !== undefined && { startingSubPhase }),
    fixture: {
      ...(start.paysWinnings !== undefined && { paysWinnings: start.paysWinnings }),
      ...(start.competition !== undefined && { competition: start.competition }),
      ...(start.pregameInducements !== undefined && { pregameInducements: start.pregameInducements }),
    },
    ...(gameType !== undefined && venue !== undefined && { format: formatOf({ gameType, venue }) }),
  });
}

export function gameFrom(asked: Start): HeadlessGame {
  const start = structuredClone(asked);
  const initialState = openingState(start);
  if (start.knockout) initialState.knockout = true;
  if (start.weather !== undefined) initialState.weather = start.weather;
  if (start.forecast !== undefined) initialState.forecast = start.forecast;
  return new HeadlessGame({
    teams: start.teams,
    initialState,
    seed: start.seed,
    lazySnapshots: true,
    ...(start.progressionEnabled !== undefined && { progressionEnabled: start.progressionEnabled }),
  });
}

export function loaded(save: unknown): HeadlessGame {
  const game = new HeadlessGame({ matchSave: untouchedMatchSaveSchema.parse(structuredClone(save)), lazySnapshots: true });
  activateStateFormat(game.ctx.gameService.getState());
  return game;
}

const plain = (value: unknown): unknown => {
  const serialized = JSON.stringify(value);
  return parseJson(serialized, z.unknown());
};

export const matchSaveOf = (game: HeadlessGame): MatchSave => untouchedMatchSaveSchema.parse(plain(game.matchSave()));

export function onlineStateOf(game: HeadlessGame): unknown {
  return plain({
    snapshot: game.snapshot(),
    teams: game.ctx.teams,
    pending: game.pendingDecision(),
    rng: game.ctx.rng.captureState(),
    matchStats: game.ctx.matchStats.captureState(),
  });
}

export function summaryOf(game: HeadlessGame): unknown {
  return plain(game.ctx.matchStats.summary(game.ctx.teams.flatMap(({ players }) => players)).players);
}

export interface RehearsalLine {
  event: KickoffEvent;
  kickingTeamId: string;
  landing: { x: number; y: number };
  selectionLimit?: number;
}

function rehearse(game: HeadlessGame, line: RehearsalLine): void {
  const { event, kickingTeamId, landing, selectionLimit } = line;
  void game.ctx.gameService.rehearseKickoffEvent({
    event,
    landing,
    isTeam1Kicking: kickingTeamId === game.ctx.teams[0].id,
    ...(selectionLimit !== undefined && { selectionLimit }),
  });
}

function hold(game: HeadlessGame, { inventory }: { inventory: InducementInventoryEntry[] }): void {
  const profile = buildSeventsInducementProfile({ advancedLeague: false });
  game.ctx.gameService.commitInducements(profile, {}, inventory);
}

function setDice(game: HeadlessGame, { currentSeed }: { currentSeed: number }): void {
  game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed });
}

function award(game: HeadlessGame, { concedingTeamId }: { concedingTeamId?: string }): void {
  game.ctx.matchStats.applySpp([...game.ctx.teams], concedingTeamId);
}

const asks = () => undefined;

const rehearsalLineSchema: z.ZodType<RehearsalLine> = z.object({
  event: kickoffEventSchema,
  kickingTeamId: z.string(),
  landing: z.object({ x: z.number(), y: z.number() }),
  selectionLimit: z.number().exactOptional(),
});

const holdSchema = z.object({ inventory: inducementInventoryEntrySchema.array() });
const diceSchema = z.object({ currentSeed: z.number() });
const sppSchema = z.object({ concedingTeamId: z.string().exactOptional() });

const DEEDS: Record<Exclude<Deed, "reload" | "load">, (game: HeadlessGame, c: unknown) => void> = {
  formation: asks,
  path: asks,
  legal: asks,
  summary: asks,
  begin: (game) => {
    game.ctx.gameService.beginMatch();
  },
  hold: (game, c) => {
    hold(game, holdSchema.parse(c));
  },
  rehearse: (game, c) => {
    rehearse(game, rehearsalLineSchema.parse(c));
  },
  dice: (game, c) => {
    setDice(game, diceSchema.parse(c));
  },
  resync: (game, c) => {
    restoreEngine(game, readOnlineState(JSON.stringify(c)));
  },
  spp: (game, c) => {
    award(game, sppSchema.parse(c));
  },
};

function tryDeed(game: HeadlessGame, entry: Entry, deed: Exclude<Deed, "reload" | "load">): string | undefined {
  try {
    DEEDS[deed](game, structuredClone(entry.c));
    return undefined;
  } catch (error) {
    return `command-failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

export async function perform(game: HeadlessGame, entry: Entry): Promise<Played> {
  if (entry.do === undefined) {
    const { ok, reason } = await game.execute(structuredClone(entry.c));
    await settle();
    return { game, ...(!ok && { refusal: reason ?? "refused" }) };
  }
  await settle(QUIET);
  if (entry.do === "reload" || entry.do === "load") {
    const next = loaded(entry.c);
    await settle(QUIET);
    return { game: next };
  }
  const refusal = tryDeed(game, entry, entry.do);
  await settle(QUIET);
  return { game, refusal };
}

const PRESENTATION_NUMBER = /("presentationId":"[a-z-]+)-\d+"/g;

function asSent({ name, data }: SentEvent): SentEvent {
  if (data === undefined) return { name };
  const text = canonical(data).replaceAll(PRESENTATION_NUMBER, '$1"');
  return { name, data: parseJson(text, z.unknown()) };
}

function eventsAsSent(game: HeadlessGame): SentEvent[] {
  const sent: SentEvent[] = [];
  let log: SentEvent[] = [];
  const watched = (events: SentEvent[]) => {
    events.push = (...added: SentEvent[]) => {
      sent.push(...added.map((event) => asSent(event)));
      return Array.prototype.push.apply(events, added);
    };
    return events;
  };
  Object.defineProperty(game, "eventLog", {
    get: () => log,
    set: (events: SentEvent[]) => {
      log = watched(events);
    },
  });
  Reflect.set(game, "eventLog", []);
  return sent;
}

function stateParts(game: HeadlessGame) {
  return {
    snapshot: game.snapshot(),
    pending: game.pendingDecision(),
    rng: game.ctx.rng.captureState(),
    stats: game.ctx.matchStats.captureState(),
  };
}

const NOT_AT_REST = "-";

function restingSave(game: HeadlessGame): MatchSave | undefined {
  return game.isAtRest() ? { ...matchSaveOf(game), savedAt: 0 } : undefined;
}

async function legalNow(game: HeadlessGame): Promise<unknown> {
  const { legalActions } = await game.execute({ type: "legal-actions" });
  return legalActions;
}

const EVENTLESS: ReadonlySet<Deed | undefined> = new Set<Deed>([
  "reload",
  "load",
  "resync",
  "dice",
  "formation",
  "path",
  "legal",
  "summary",
]);

export class Recorder {
  private readonly lines: string[] = [];
  private sent: SentEvent[] = [];
  private readonly full: boolean;
  game: HeadlessGame;

  constructor(game: HeadlessGame, start: Start | undefined, full: boolean) {
    this.full = full;
    this.game = game;
    activateStateFormat(game.ctx.gameService.getState());
    this.lines.push(
      JSON.stringify({
        ...(start && { start }),
        save: matchSaveOf(game),
        s: stateChecksum(game),
        ...(full && { state: stateParts(game) }),
      })
    );
    this.sent = eventsAsSent(game);
  }

  async record(entry: Entry): Promise<string | undefined> {
    const before = this.game;
    const { game, refusal } = await perform(before, entry);
    if (game !== before) {
      this.game = game;
      this.sent = eventsAsSent(game);
    }
    const sent = this.sent.splice(0);
    const events = EVENTLESS.has(entry.do) ? [] : sent;
    const sum = stateChecksum(game);
    const saved = restingSave(game);
    const state = this.full ? stateParts(game) : undefined;
    const legal = await legalNow(game);
    const eventSum = fnv1a(canonical(events));
    const legalSum = fnv1a(canonical(legal));
    const savedSum = saved === undefined ? NOT_AT_REST : fnv1a(canonical(saved));
    this.lines.push(
      JSON.stringify({
        ...(entry.do !== undefined && { do: entry.do }),
        c: entry.c,
        ok: refusal === undefined,
        ...(refusal !== undefined && { r: refusal }),
        s: sum,
        e: eventSum,
        l: legalSum,
        m: savedSum,
        ...(game.isSuspended() && { u: true }),
        ...(entry.d !== undefined && { d: entry.d }),
        ...(this.full && { state, saved, legal, events }),
      })
    );
    return refusal;
  }

  write(file: string): void {
    fs.writeFileSync(file, gzipSync(`${this.lines.join("\n")}\n`));
  }
}
