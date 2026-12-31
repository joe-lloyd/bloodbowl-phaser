import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { canonical, fnv1a, stateChecksum } from "../../src/headless/checksum";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { GameType } from "../../src/game/variants/gameTypes";
import { activateMatchFormat, activateStateFormat, DEATHBOWL_FORMAT, type MatchFormat } from "../../src/game/variants/activeMatch";
import { playgroundLanding, playgroundScenario } from "../../src/data/kickoffPlayground";
import type { KickoffTableId } from "../../src/game/variants/gameTypeRules";
import { planMatches } from "../../src/simulation/commands/run";
import { type CoachName, makeCoach } from "../../src/simulation/commands/shared";
import type { Coach, CoachContext } from "../../src/simulation/coach";
import { type CoachRng, createCoachRng } from "../../src/simulation/rng";
import { enumerateDecision } from "../../src/simulation/candidates";
import { arenaSquad } from "../../src/game/deathbowl/squad";
import { stabilizeIds } from "../../src/headless/createHeadlessGame";
import { createLineupTeam } from "../../src/simulation/lineups";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { runMatch, seededFormat } from "../../src/simulation/runMatch";
import type { InducementInventoryEntry } from "../../src/types/Inducements";
import { RosterName } from "../../src/types/Team";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { recordHarvested } from "./harvested";
import type { HarvestedStep } from "./harvestSetup";
import { harvestEntry, parseHarvestStart } from "./harvestInput";
import {
  type DecisionLine,
  type Entry,
  gameFrom,
  loaded,
  matchSaveOf,
  onlineStateOf,
  perform,
  Recorder,
  type RehearsalLine,
  type Start,
  summaryOf,
} from "./recorder";
import {
  afterMatch,
  buyInducements,
  KICKOFF_TABLE_EVENTS,
  mischievous,
  namedFormat,
  questionLine,
  wildArena,
  wildStart,
  wildTeam,
  wildWeather,
} from "./wild";

type Kind = "lineups" | "arena" | "wild" | "wild-arena" | "rehearsal";

const STREET_BOWL = "street-bowl" satisfies GameType;
const BEACH_BOWL = "beach-bowl" satisfies GameType;
const GUTTER_BOWL = "gutter-bowl" satisfies GameType;
const WILD_ARENA = "wild-arena" satisfies Kind;

interface Suite {
  label: string;
  kind: Kind;
  gameType?: GameType;
  games: number;
  coach: CoachName;
  maxCommands?: number;
  clumsy?: boolean;
}

const FIRST_SEED = 7000;
const LINEUP_REROLLS = 3;
const DEATHBOWL_COMMANDS = 8000;
const WILD_COMMANDS = 2500;

const SUITES: readonly Suite[] = [
  { label: "sevens", kind: "lineups", games: 210, coach: "planner" },
  { label: STREET_BOWL, kind: "lineups", gameType: STREET_BOWL, games: 40, coach: "planner" },
  { label: BEACH_BOWL, kind: "lineups", gameType: BEACH_BOWL, games: 40, coach: "planner" },
  { label: GUTTER_BOWL, kind: "lineups", gameType: GUTTER_BOWL, games: 40, coach: "planner" },
  { label: "hard-sevens", kind: "lineups", games: 12, coach: "hard" },
  { label: "hard-gutter", kind: "lineups", gameType: GUTTER_BOWL, games: 4, coach: "hard" },
  { label: "random-sevens", kind: "lineups", games: 120, coach: "random" },
  { label: "random-street", kind: "lineups", gameType: STREET_BOWL, games: 40, coach: "random" },
  { label: "random-beach", kind: "lineups", gameType: BEACH_BOWL, games: 40, coach: "random" },
  { label: "random-gutter", kind: "lineups", gameType: GUTTER_BOWL, games: 40, coach: "random" },
  { label: "clumsy-sevens", kind: "lineups", games: 60, coach: "planner", clumsy: true },
  { label: "clumsy-random", kind: "lineups", games: 60, coach: "random", clumsy: true },
  { label: "clumsy-street", kind: "lineups", gameType: STREET_BOWL, games: 20, coach: "planner", clumsy: true },
  { label: "clumsy-beach", kind: "lineups", gameType: BEACH_BOWL, games: 20, coach: "planner", clumsy: true },
  { label: "clumsy-gutter", kind: "lineups", gameType: GUTTER_BOWL, games: 20, coach: "planner", clumsy: true },
  { label: "deathbowl", kind: "arena", games: 12, coach: "planner", maxCommands: DEATHBOWL_COMMANDS },
  { label: "deathbowl-random", kind: "arena", games: 40, coach: "random", maxCommands: DEATHBOWL_COMMANDS },
  { label: "deathbowl-clumsy", kind: "arena", games: 12, coach: "random", maxCommands: DEATHBOWL_COMMANDS, clumsy: true },
  { label: "wild-random", kind: "wild", games: 160, coach: "random", maxCommands: WILD_COMMANDS },
  { label: "wild-planner", kind: "wild", games: 80, coach: "planner", maxCommands: WILD_COMMANDS },
  { label: WILD_ARENA, kind: WILD_ARENA, games: 40, coach: "random", maxCommands: DEATHBOWL_COMMANDS },
  { label: "wild-arena-planner", kind: WILD_ARENA, games: 12, coach: "planner", maxCommands: DEATHBOWL_COMMANDS },
  { label: "rehearsal", kind: "rehearsal", games: KICKOFF_TABLE_EVENTS.length * 4, coach: "random", maxCommands: 70 },
];

const QUERIES: ReadonlySet<unknown> = new Set(["state", "legal-actions", "offer-inducements"]);
const ACTIONS = ["move", "block", "blitz", "pass", "handoff", "foul", "secureBall", "gaze", "throwBomb", "stab"];

type Planned = ReturnType<typeof planMatches>[number];

function countedRng(rng: CoachRng, drawn: { count: number }): CoachRng {
  const count = <T>(value: T): T => {
    drawn.count++;
    return value;
  };
  return {
    next: () => count(rng.next()),
    int: (max) => count(rng.int(max)),
    pick: (items) => count(rng.pick(items)),
  };
}

function spoiled(command: unknown, game: HeadlessGame, rng: CoachRng): unknown {
  if (typeof command !== "object" || command === null) return command;
  const players = game.ctx.teams.flatMap((team) => team.players.map(({ id }) => id));
  const spoil = (key: string, value: unknown): unknown => {
    if (rng.int(3) > 0) return value;
    if (typeof value === "number") return value + rng.int(5) - 2;
    if (typeof value === "boolean") return !value;
    if (key === "action") return rng.pick(ACTIONS);
    return key.endsWith("Id") && players.includes(String(value)) ? rng.pick(players) : value;
  };
  const changed = { ...command };
  for (const [key, value] of Object.entries(command)) {
    if (key !== "type") Reflect.set(changed, key, spoil(key, value));
  }
  return changed;
}

const commandsIn = (entries: readonly Entry[]): unknown[] =>
  entries.flatMap((entry) => (entry.do === undefined ? [entry.c] : []));

function clumsyCoach(coach: Coach, entries: readonly Entry[], seed: number): Coach {
  const rng = createCoachRng(seed ^ 0x5f3759df);
  return {
    name: coach.name,
    ...(coach.carryPlan && { carryPlan: coach.carryPlan.bind(coach) }),
    async choose(context) {
      if (entries.length > 0 && rng.int(12) === 0) {
        const command = rng.pick(commandsIn(entries));
        await context.game.execute(spoiled(command, context.game, rng));
      }
      return coach.choose(context);
    },
  };
}

type Decided = (line: DecisionLine) => void;

function watchedCoach(coach: Coach, full: boolean, decided: Decided): Coach {
  const drawn = { count: 0 };
  return {
    name: coach.name,
    ...(coach.carryPlan && { carryPlan: coach.carryPlan.bind(coach) }),
    async choose(context: CoachContext) {
      const before = drawn.count;
      const { candidates, teamId } = context.point;
      const choice = await coach.choose({
        game: context.game,
        get snapshot() {
          return context.snapshot;
        },
        point: context.point,
        rng: countedRng(context.rng, drawn),
      });
      decided({
        team: teamId,
        count: candidates.length,
        sum: fnv1a(canonical(candidates)),
        index: choice.index,
        drawn: before,
        ...(choice.note !== undefined && { note: choice.note }),
        ...(full && { candidates }),
      });
      return choice;
    },
  };
}

function lineupStart(suite: Suite, { seed, rosters }: Planned): Start {
  const seated = [
    { roster: rosters[0], name: "Home", color: 0xcc0000, id: "team1" },
    { roster: rosters[1], name: "Away", color: 0x0000cc, id: "team2" },
  ];
  return {
    teams: seated.map(({ roster, name, color, id }) => ({
      ...stabilizeIds(createLineupTeam(roster, name, color), id),
      rerolls: LINEUP_REROLLS,
    })),
    seed,
    startingPhase: GamePhase.SETUP,
    ...(suite.gameType !== undefined && namedFormat(seededFormat(suite.gameType, seed))),
  };
}

function arenaStart({ seed }: Planned): Start {
  const rosters = Object.values(RosterName);
  const teams = [0, 1, 2, 3].map((seat) => {
    const roster = rosters[(seed * 7 + seat * 5) % rosters.length] ?? RosterName.HUMAN;
    return stabilizeIds(arenaSquad(roster, roster, 0xcc0000), `seat${String(seat)}`);
  });
  return { teams, seed, startingPhase: GamePhase.SETUP, ...DEATHBOWL_FORMAT };
}

const TABLE_FORMATS: Record<KickoffTableId, MatchFormat> = {
  sevens: { gameType: "sevens", venue: "stadium" },
  "street-bowl": { gameType: STREET_BOWL, venue: "street" },
  "beach-bowl": { gameType: BEACH_BOWL, venue: "beach" },
  "gutter-street": { gameType: GUTTER_BOWL, venue: "gutter-street" },
  "gutter-sewer": { gameType: GUTTER_BOWL, venue: "gutter-sewer" },
};

interface Rehearsed {
  start: Start;
  line: RehearsalLine;
}

function rehearsalStart({ seed }: Planned, rng: CoachRng): Rehearsed {
  const planned = KICKOFF_TABLE_EVENTS[(seed - FIRST_SEED) % KICKOFF_TABLE_EVENTS.length];
  if (!planned) throw new Error("no kick-off event to rehearse");
  const { event, table } = planned;
  const format = Object.entries(TABLE_FORMATS).find(([id]) => id === table)?.[1];
  if (!format) throw new Error(`unknown kick-off table ${table}`);
  const scene = { id: event, event, label: event, group: table, coach: "kicking" as const, format };
  activateMatchFormat(scene.format);
  const kicking = rng.pick(["team1", "team2"] as const);
  const teams = ["team1", "team2"].map((id) => wildTeam(rng, id, (roster) => createLineupTeam(roster, id, 0xcc0000)));
  for (const team of teams) {
    delete team.club;
    delete team.advancementMode;
  }
  const rosters = { team1: RosterName.HUMAN, team2: RosterName.HUMAN };
  const scenario = playgroundScenario({ scene, kicking, rosters, players: null });
  const landing = playgroundLanding(scenario, kicking);
  const limit = rng.int(7);
  return {
    start: {
      teams,
      seed,
      startingPhase: GamePhase.KICKOFF,
      startingSubPhase: SubPhase.RESOLVE_KICKOFF,
      ...namedFormat(scene.format),
      scenario: { ...scenario, setup: { ...scenario.setup, bribes: { team1: rng.int(3), team2: rng.int(3) } } },
      weather: wildWeather(rng, scene.format),
    },
    line: { event: planned.event, kickingTeamId: kicking, landing, ...(limit > 0 && { selectionLimit: limit }) },
  };
}

type Commit = HeadlessGame["ctx"]["gameService"]["commitInducements"];

class Stuck extends Error {}

const STUCK_AFTER_MS = 5000;

function orStuck<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stuck = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Stuck("the engine never answers"));
    }, STUCK_AFTER_MS);
  });
  return Promise.race([work, stuck]).finally(() => {
    clearTimeout(timer);
  });
}

class Tape {
  readonly entries: Entry[] = [];
  readonly game: HeadlessGame;
  private readonly decisions = new Map<number, DecisionLine>();
  private current: HeadlessGame;
  private isBusy = false;

  constructor(game: HeadlessGame) {
    this.current = game;
    this.watchPurchases();
    const execute = (command: unknown) => this.execute(command);
    this.game = new Proxy(game, {
      get: (_, key) => {
        if (key === "execute") return execute;
        const value: unknown = Reflect.get(this.current, key, this.current);
        if (typeof value !== "function") return value;
        const bound: unknown = value.bind(this.current);
        return bound;
      },
    });
  }

  private watchPurchases(): void {
    const { gameService } = this.current.ctx;
    const commit = gameService.commitInducements.bind(gameService);
    const watched: Commit = (profile, budgets, inventory: InducementInventoryEntry[]) => {
      if (!this.isBusy) this.entries.push({ do: "hold", c: { inventory: structuredClone(inventory) } });
      commit(profile, budgets, inventory);
    };
    gameService.commitInducements = watched;
  }

  private async execute(command: unknown): ReturnType<HeadlessGame["execute"]> {
    const type = typeof command === "object" && command !== null && "type" in command ? command.type : undefined;
    if (!QUERIES.has(type)) this.entries.push({ c: structuredClone(command) });
    this.isBusy = true;
    const response = await orStuck(this.current.execute(command));
    this.isBusy = false;
    return response;
  }

  decide(line: DecisionLine): void {
    this.decisions.set(this.entries.length, line);
  }

  async do(entry: Entry): Promise<void> {
    this.entries.push(entry);
    this.isBusy = true;
    const { game } = await perform(this.current, entry);
    this.isBusy = false;
    if (game === this.current) return;
    this.current = game;
    this.watchPurchases();
  }

  told(): Entry[] {
    return this.entries.map((entry, place) => {
      const d = this.decisions.get(place);
      return d === undefined ? entry : { ...entry, d };
    });
  }
}

const RELOAD_SHARE = 0.03;
const RELOAD_QUESTION_SHARE = 0.25;
const QUESTION_SHARE = 0.04;

function mayReloadQuestion(game: HeadlessGame): boolean {
  const { gameService, teams } = game.ctx;
  const { kick } = gameService.getState();
  const isKickInFlight = kick !== undefined && kick.stage !== "landed";
  const isLatched = gameService.captureTurnManagerState().turnoverInProgress;
  return game.pendingDecision()?.type === "apothecary" && teams.length === 2 && !isLatched && !isKickInFlight;
}

function interlude(game: HeadlessGame, rng: CoachRng): Entry | null {
  const isAsked = mayReloadQuestion(game);
  if (isAsked && rng.next() < RELOAD_QUESTION_SHARE) return { do: "reload", c: matchSaveOf(game) };
  if (rng.next() < QUESTION_SHARE) return questionLine(game, rng);
  if (!game.isAtRest() || rng.next() >= RELOAD_SHARE) return null;
  const isOnlineMatch = game.ctx.teams.length === 2 && rng.int(2) === 0;
  return isOnlineMatch ? { do: "resync", c: onlineStateOf(game) } : { do: "reload", c: matchSaveOf(game) };
}

function interrupted(coach: Coach, tape: Tape, rng: CoachRng): Coach {
  return {
    name: coach.name,
    ...(coach.carryPlan && { carryPlan: coach.carryPlan.bind(coach) }),
    async choose(context) {
      const entry = interlude(tape.game, rng);
      if (entry) await tape.do(entry);
      return coach.choose(context);
    },
  };
}

interface FourSeatPlay {
  game: HeadlessGame;
  coach: Coach;
  seed: number;
  maxCommands: number;
}

async function playCommands(game: HeadlessGame, commands: readonly unknown[], refused: Set<string>): Promise<number> {
  let played = 0;
  for (const command of commands) {
    played++;
    const { ok } = await game.execute(command);
    if (!ok) {
      refused.add(JSON.stringify(commands));
      break;
    }
    refused.clear();
  }
  return played;
}

async function playFourSeats({ game, coach, seed, maxCommands }: FourSeatPlay): Promise<void> {
  const rng = createCoachRng(seed);
  const refused = new Set<string>();
  for (let played = 0; played < maxCommands && game.snapshot().phase !== GamePhase.GAME_OVER; ) {
    const point = await enumerateDecision(game, null);
    const candidates = point.candidates.filter(({ commands }) => !refused.has(JSON.stringify(commands)));
    if (candidates.length === 0) return;
    const choice = await coach.choose({ game, snapshot: game.snapshot(), point: { ...point, candidates }, rng });
    const candidate = fixtureValue(candidates[choice.index] ?? candidates[0]);
    const commands = candidate.commands;
    played += await playCommands(game, commands, refused);
  }
}

async function playPair({ suite, match, game, coach }: { suite: Suite; match: Planned; game: HeadlessGame; coach: Coach }): Promise<void> {
  activateStateFormat(game.ctx.gameService.getState());
  await runMatch({
    seed: match.seed,
    rosters: match.rosters,
    coaches: [coach, coach],
    game,
    ...(suite.maxCommands !== undefined && { maxCommands: suite.maxCommands }),
  });
}

const WILD_SALT = 0x2545f491;
const MISCHIEF_SHARE = 0.08;

const isWild = ({ kind }: Suite): boolean => kind !== "lineups" && kind !== "arena";

function coachFor({ suite, match, tape, full }: { suite: Suite; match: Planned; tape: Tape; full: boolean }): Coach {
  const named = makeCoach(suite.coach, []);
  const clumsy = suite.clumsy ? clumsyCoach(named, tape.entries, match.seed) : named;
  const rng = createCoachRng(match.seed ^ ~WILD_SALT);
  const wild = isWild(suite) ? interrupted(mischievous(clumsy, rng, MISCHIEF_SHARE), tape, rng) : clumsy;
  return watchedCoach(wild, full, (line) => {
    tape.decide(line);
  });
}

async function finish(tape: Tape, rng: CoachRng): Promise<void> {
  const { game } = tape;
  const { phase, result } = game.ctx.gameService.getState();
  if (phase !== GamePhase.GAME_OVER) return;
  await afterMatch(game, rng, (command) => game.execute(command));
  const conceding = result?.concedingTeamId === undefined ? {} : { concedingTeamId: result.concedingTeamId };
  await tape.do({ do: "summary", c: summaryOf(game) });
  await tape.do({ do: "spp", c: conceding });
  await tape.do({ do: "summary", c: summaryOf(game) });
  await tape.do({ do: "spp", c: conceding });
}

const MOST_OPEN_QUESTIONS = 20;

async function answerOpenQuestions(game: HeadlessGame): Promise<void> {
  for (let asked = 0; asked < MOST_OPEN_QUESTIONS && game.isSuspended(); asked++) {
    const { candidates } = await enumerateDecision(game, null);
    const commands = candidates[0]?.commands ?? [];
    for (const command of commands) await game.execute(command);
  }
}

interface Performance {
  start: Start;
  entries: Entry[];
  last: string | null;
}

function startOf(suite: Suite, match: Planned, rng: CoachRng): { start: Start; line?: RehearsalLine } {
  switch (suite.kind) {
    case "lineups":
      return { start: lineupStart(suite, match) };
    case "arena":
      return { start: arenaStart(match) };
    case "wild":
      return { start: wildStart(rng, match.seed, suite.gameType) };
    case WILD_ARENA:
      return { start: wildArena(rng, match.seed) };
    case "rehearsal":
      return rehearsalStart(match, rng);
  }
}

async function performed(suite: Suite, match: Planned, full: boolean): Promise<Performance> {
  const rng = createCoachRng(match.seed ^ WILD_SALT);
  const { start, line } = startOf(suite, match, rng);
  const tape = new Tape(gameFrom(start));
  const { game } = tape;
  const coach = coachFor({ suite, match, tape, full });
  const isArena = start.teams.length === 4;
  if (isArena) await tape.do({ do: "begin", c: {} });
  if (suite.kind === "wild") await buyInducements(game, rng, (command) => game.execute(command));
  if (line) {
    await tape.do({ do: "hold", c: { inventory: [] } });
    await answerOpenQuestions(game);
    await tape.do({ do: "rehearse", c: line });
  }
  try {
    if (isArena) await playFourSeats({ game, coach, seed: match.seed, maxCommands: suite.maxCommands ?? DEATHBOWL_COMMANDS });
    else await playPair({ suite, match, game, coach });
    if (isWild(suite)) await finish(tape, rng);
  } catch (error) {
    if (!(error instanceof Stuck)) throw error;
    process.stdout.write(`STUCK ${suite.label} ${String(match.seed)}: ${JSON.stringify(tape.entries.at(-1))}\n`);
    return { start, entries: tape.told().slice(0, -1), last: null };
  }
  return { start, entries: tape.told(), last: stateChecksum(game) };
}

async function fromFirstCommand(start: Start, entries: Entry[], full: boolean): Promise<Recorder> {
  const game = gameFrom(start);
  while (entries[0]?.do !== undefined || (entries.length > 0 && game.isSuspended())) {
    const deed = entries.shift();
    if (deed) await perform(game, deed);
  }
  return new Recorder(loaded(matchSaveOf(game)), undefined, full);
}

async function recordMatch({ suite, index, out, full }: { suite: Suite; index: number; out: string; full: boolean }): Promise<number> {
  const match = planMatches({ seed: FIRST_SEED, games: suite.games, rosters: Object.values(RosterName) })[index];
  if (!match) throw new Error(`${suite.label} has no match ${String(index)}`);
  const { start, entries, last } = await performed(suite, match, full);
  const recorder = isWild(suite) ? new Recorder(gameFrom(start), start, full) : await fromFirstCommand(start, entries, full);
  for (const entry of entries) await recorder.record(entry);
  if (last !== null && stateChecksum(recorder.game) !== last)
    process.stdout.write(`DRIFTED ${suite.label} ${String(match.seed)}\n`);
  recorder.write(path.join(out, `${suite.label}-${String(match.seed)}.jsonl.gz`));
  return entries.length;
}

const USAGE = `Usage: tsx scripts/rust-parity/record.ts <out folder> [--suite <label>] [--from <n>] [--games <n>] [--full]
       tsx scripts/rust-parity/record.ts <out folder> --harvest <folder> [--part <n> --parts <n>]
       tsx scripts/rust-parity/record.ts <out folder> --again <recording>`;

function option(argv: readonly string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

const harvestedStepSchema = z.object({
  c: z.unknown(),
  save: z.unknown().exactOptional(),
  suspended: z.boolean(),
  rolls: z.tuple([z.number(), z.number()]).array(),
});

const recordingStartSchema = z.looseObject({
  start: z.unknown().exactOptional(),
  save: z.unknown(),
});

async function recordHarvest(folder: string, out: string, argv: readonly string[]): Promise<void> {
  const parts = Number(option(argv, "--parts") ?? 1);
  const part = Number(option(argv, "--part") ?? 1);
  const files = fs.readdirSync(folder).filter((file) => file.endsWith(".json.gz")).sort();
  for (const [index, file] of files.entries()) {
    if (index % parts !== part - 1) continue;
    const archive = fs.readFileSync(path.join(folder, file));
    const text = gunzipSync(archive).toString();
    const steps: HarvestedStep[] = parseJson(text, harvestedStepSchema.array());
    const name = path.basename(file, ".json.gz");
    for (const dice of ["as played", 11, 22] as const) await recordHarvested({ name, steps }, out, dice);
  }
}

async function recordAgain(file: string, out: string): Promise<void> {
  const text = fs.readFileSync(file).toString().trimEnd();
  const lines = text.split("\n");
  const firstText = fixtureValue(lines.shift());
  const first = parseJson(firstText, recordingStartSchema);
  const start = first.start ? parseHarvestStart(first.start) : undefined;
  const game = start ? gameFrom(start) : loaded(first.save);
  const recorder = new Recorder(game, start, true);
  for (const line of lines) {
    const entry = harvestEntry(line);
    await recorder.record({ ...(entry.do !== undefined && { do: entry.do }), c: entry.c });
  }
  recorder.write(path.join(out, "again.jsonl.gz"));
}

async function recordSuites(out: string, argv: readonly string[]): Promise<void> {
  const wanted = option(argv, "--suite");
  const from = Number(option(argv, "--from") ?? 0);
  const games = Number(option(argv, "--games") ?? Infinity);
  const full = argv.includes("--full");
  for (const suite of SUITES) {
    if (wanted !== undefined && suite.label !== wanted) continue;
    const last = Math.min(suite.games, from + games);
    for (let index = from; index < last; index++) {
      const count = await recordMatch({ suite, index, out, full });
      process.stdout.write(`${suite.label} ${String(index)}: ${String(count)} commands\n`);
    }
  }
}

async function recordRequested(argv: readonly string[], out: string): Promise<void> {
  const again = option(argv, "--again");
  if (again !== undefined) return recordAgain(again, out);
  const harvest = option(argv, "--harvest");
  if (harvest !== undefined) return recordHarvest(harvest, out, argv);
  await recordSuites(out, argv);
}

async function main(argv: readonly string[]): Promise<number> {
  const [out] = argv;
  if (!out || out.startsWith("--")) {
    console.error(USAGE);
    return 2;
  }
  fs.mkdirSync(out, { recursive: true });
  console.log = () => undefined;
  await recordRequested(argv, out);
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
