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
  { label: "random-sevens", games: 120, coach: "random" },
  { label: "random-street", gameType: "street-bowl", games: 40, coach: "random" },
  { label: "random-beach", gameType: "beach-bowl", games: 40, coach: "random" },
  { label: "random-gutter", gameType: "gutter-bowl", games: 40, coach: "random" },
];

const QUERIES: ReadonlySet<string> = new Set(["state", "legal-actions", "offer-inducements"]);

interface StepLine {
  c: HeadlessCommand;
  ok: boolean;
  r?: string;
  s: string;
  e: string;
  l: string;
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

async function playedCommands(suite: Suite, seed: number, rosters: [RosterName, RosterName]) {
  const coach = makeCoach(suite.coach, []);
  const game = createSimGame(seed, rosters, 3, "sevens-lineup", suite.gameType);
  const commands: HeadlessCommand[] = [];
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
    seed,
    rosters,
    coaches: [coach, coach],
    game,
    ...(suite.gameType !== undefined && { gameType: suite.gameType }),
    ...(suite.maxCommands !== undefined && { maxCommands: suite.maxCommands }),
  });
  if (save === null) throw new Error(`Match ${String(seed)} never started`);
  return { commands, save: String(save), last: stateChecksum(game) };
}

async function recordMatch(suite: Suite, index: number, out: string, full: boolean): Promise<number> {
  const match = planMatches({ seed: FIRST_SEED, games: suite.games, rosters: Object.values(RosterName) })[index];
  if (!match) throw new Error(`${suite.label} has no match ${String(index)}`);
  const { commands, save, last } = await playedCommands(suite, match.seed, match.rosters);
  const game = new HeadlessGame({ matchSave: JSON.parse(save), lazySnapshots: true });
  activateStateFormat(game.ctx.gameService.getState());
  const first = { save: JSON.parse(save), s: stateChecksum(game), ...(full && { state: stateParts(game) }) };
  const lines = [JSON.stringify(first)];
  const sent = eventsAsSent(game);
  for (const command of commands) {
    const response = await game.execute(command);
    await settle();
    const events = sent.splice(0);
    lines.push(JSON.stringify(await stepLine(game, command, response, events, full)));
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
