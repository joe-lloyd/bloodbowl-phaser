import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { canonical, fnv1a, stateChecksum } from "../../src/headless/checksum";
import { HeadlessGame, tick } from "../../src/headless/HeadlessGame";
import type { CommandResponse, HeadlessCommand } from "../../src/headless/protocol";
import type { GameType } from "../../src/game/variants/gameTypes";
import { activateStateFormat } from "../../src/game/variants/activeMatch";
import { planMatches } from "../../src/simulation/commands/run";
import { type CoachName, makeCoach } from "../../src/simulation/commands/shared";
import type { Coach, CoachContext } from "../../src/simulation/coach";
import type { CoachRng } from "../../src/simulation/rng";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";

interface Suite {
  label: string;
  gameType?: GameType;
  games: number;
  coach: CoachName;
  maxCommands?: number;
}

const FIRST_SEED = 7000;

const SUITES: readonly Suite[] = [
  { label: "sevens", games: 210, coach: "planner" },
  { label: "street-bowl", gameType: "street-bowl", games: 40, coach: "planner" },
  { label: "beach-bowl", gameType: "beach-bowl", games: 40, coach: "planner" },
  { label: "gutter-bowl", gameType: "gutter-bowl", games: 40, coach: "planner" },
  { label: "hard-sevens", games: 12, coach: "hard" },
  { label: "hard-gutter", gameType: "gutter-bowl", games: 4, coach: "hard" },
  { label: "random-sevens", games: 120, coach: "random" },
  { label: "random-street", gameType: "street-bowl", games: 40, coach: "random" },
  { label: "random-beach", gameType: "beach-bowl", games: 40, coach: "random" },
  { label: "random-gutter", gameType: "gutter-bowl", games: 40, coach: "random" },
];

const QUERIES: ReadonlySet<string> = new Set(["state", "legal-actions", "offer-inducements"]);

interface DecisionLine {
  team: string;
  count: number;
  sum: string;
  index: number;
  drawn: number;
  note?: string;
  candidates?: unknown;
}

interface StepLine {
  c: HeadlessCommand;
  ok: boolean;
  r?: string;
  s: string;
  e: string;
  l: string;
  d?: DecisionLine;
  state?: unknown;
  events?: unknown;
}

function stateParts(game: HeadlessGame) {
  return {
    snapshot: game.snapshot(),
    pending: game.pendingDecision(),
    rng: game.ctx.rng.captureState(),
    stats: game.ctx.matchStats.captureState(),
  };
}

interface SentEvent {
  name: string;
  data?: unknown;
}

const PRESENTATION_NUMBER = /("presentationId":"[a-z-]+)-\d+"/g;

function asSent({ name, data }: SentEvent): SentEvent {
  if (data === undefined) return { name };
  const text = canonical(data).replaceAll(PRESENTATION_NUMBER, '$1"');
  return { name, data: JSON.parse(text) };
}

function eventsAsSent(game: HeadlessGame): SentEvent[] {
  const sent: SentEvent[] = [];
  let log: SentEvent[] = [];
  const watched = (events: SentEvent[]) => {
    events.push = (...added: SentEvent[]) => {
      sent.push(...added.map(asSent));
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
  return sent;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) await tick();
}

async function legalActions(game: HeadlessGame): Promise<unknown> {
  const { legalActions: legal } = await game.execute({ type: "legal-actions" });
  return legal;
}

async function stepLine(
  game: HeadlessGame,
  command: HeadlessCommand,
  response: CommandResponse,
  events: readonly SentEvent[],
  full: boolean
): Promise<StepLine> {
  return {
    c: command,
    ok: response.ok,
    ...(response.reason !== undefined && { r: response.reason }),
    s: stateChecksum(game),
    e: fnv1a(canonical(events)),
    l: fnv1a(canonical(await legalActions(game))),
    ...(full && { state: stateParts(game), events }),
  };
}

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

type Planned = ReturnType<typeof planMatches>[number];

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

interface Played {
  commands: HeadlessCommand[];
  decisions: Map<number, DecisionLine>;
  save: string;
  last: string;
}

async function playedCommands(suite: Suite, match: Planned, full: boolean): Promise<Played> {
  const game = createSimGame(match.seed, match.rosters, 3, "sevens-lineup", suite.gameType);
  const commands: HeadlessCommand[] = [];
  const decisions = new Map<number, DecisionLine>();
  const coach = watchedCoach(makeCoach(suite.coach, []), full, (line) => decisions.set(commands.length, line));
  let save: string | null = null;
  const execute = game.execute.bind(game);
  game.execute = (command: unknown) => {
    const asked = command as HeadlessCommand;
    if (QUERIES.has(asked.type)) return execute(command);
    if (save === null && game.isAtRest() && game.pendingDecision() === null)
      save = JSON.stringify(game.matchSave());
    if (save !== null) commands.push(structuredClone(asked));
    return execute(command);
  };
  await runMatch({
    seed: match.seed,
    rosters: match.rosters,
    coaches: [coach, coach],
    game,
    ...(suite.gameType !== undefined && { gameType: suite.gameType }),
    ...(suite.maxCommands !== undefined && { maxCommands: suite.maxCommands }),
  });
  if (save === null) throw new Error(`Match ${String(match.seed)} never started`);
  return { commands, decisions, save: String(save), last: stateChecksum(game) };
}

async function recordMatch(suite: Suite, index: number, out: string, full: boolean): Promise<number> {
  const match = planMatches({ seed: FIRST_SEED, games: suite.games, rosters: Object.values(RosterName) })[index];
  if (!match) throw new Error(`${suite.label} has no match ${String(index)}`);
  const { commands, decisions, save, last } = await playedCommands(suite, match, full);
  const game = new HeadlessGame({ matchSave: JSON.parse(save), lazySnapshots: true });
  activateStateFormat(game.ctx.gameService.getState());
  const first = { save: JSON.parse(save), s: stateChecksum(game), ...(full && { state: stateParts(game) }) };
  const lines = [JSON.stringify(first)];
  const sent = eventsAsSent(game);
  for (const [place, command] of commands.entries()) {
    const response = await game.execute(command);
    await settle();
    const events = sent.splice(0);
    const decision = decisions.get(place);
    const line = await stepLine(game, command, response, events, full);
    lines.push(JSON.stringify(decision === undefined ? line : { ...line, d: decision }));
  }
  if (stateChecksum(game) !== last) process.stdout.write(`DRIFTED ${suite.label} ${String(match.seed)}\n`);
  const name = `${suite.label}-${String(match.seed)}.jsonl.gz`;
  fs.writeFileSync(path.join(out, name), gzipSync(`${lines.join("\n")}\n`));
  return commands.length;
}

const USAGE = `Usage: tsx scripts/rust-parity/record.ts <out folder> [--suite <label>] [--from <n>] [--games <n>] [--full]`;

function option(argv: readonly string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

async function main(argv: readonly string[]): Promise<number> {
  const [out] = argv;
  if (!out || out.startsWith("--")) {
    console.error(USAGE);
    return 2;
  }
  fs.mkdirSync(out, { recursive: true });
  const wanted = option(argv, "--suite");
  const from = Number(option(argv, "--from") ?? 0);
  const games = Number(option(argv, "--games") ?? Infinity);
  const full = argv.includes("--full");
  console.log = () => undefined;
  for (const suite of SUITES) {
    if (wanted !== undefined && suite.label !== wanted) continue;
    const last = Math.min(suite.games, from + games);
    for (let index = from; index < last; index++) {
      const count = await recordMatch(suite, index, out, full);
      process.stdout.write(`${suite.label} ${String(index)}: ${String(count)} commands\n`);
    }
  }
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
