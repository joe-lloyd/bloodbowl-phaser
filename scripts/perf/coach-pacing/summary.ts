import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseJson } from "../../../src/boundary/json";
import { type PacingEvent, pacingEvents } from "./protocol";

interface Command {
  computer: boolean;
  start: number;
  resolved?: number;
  settled?: number;
}

interface Post {
  deadlineAt: number | null;
  reply?: number;
  scored: number;
  skipped: number;
}

interface Open {
  request: number;
  prev: Command | undefined;
  posts: Post[];
  choice?: number;
  ready?: number;
}

type CommandEvent = Extract<PacingEvent, { kind: "command" }>;

export interface Decision {
  turn: string;
  searched: boolean;
  cut: boolean;
  playouts: number;
  engine: number;
  afterOwn: number | null;
  afterOther: number | null;
  animation: number;
  search: number;
  hidden: number;
  seen: number;
  beat: number;
  wait: number;
}

const BUSY_MS = 30;

function cutOf(posts: Post[]): boolean {
  return posts.some(
    (post) => post.skipped > 0 || (post.deadlineAt !== null && (post.reply ?? Infinity) >= post.deadlineAt)
  );
}

function decide(open: Open, next: CommandEvent): Decision | null {
  const { prev, request, choice, posts } = open;
  if (choice === undefined || prev?.resolved === undefined || prev.settled === undefined) return null;
  const ready = open.ready ?? choice;
  const busy = ready - choice > BUSY_MS;
  const still = busy ? ready : Math.max(prev.settled, prev.resolved);
  const seen = busy ? 0 : Math.max(0, choice - Math.max(still, request));
  const afterResolve = request - prev.resolved;
  return {
    turn: next.turn,
    searched: posts.length > 0,
    cut: cutOf(posts),
    playouts: posts.reduce((sum, post) => sum + post.scored, 0),
    engine: prev.resolved - prev.start,
    afterOwn: prev.computer ? afterResolve : null,
    afterOther: prev.computer ? null : afterResolve,
    animation: still - prev.start,
    search: choice - request,
    hidden: choice - request - seen,
    seen,
    beat: next.t - Math.max(ready, choice),
    wait: next.t - still,
  };
}

class Timeline {
  readonly found: Decision[] = [];
  private readonly commands = new Map<number, Command>();
  private readonly posts = new Map<number, Post>();
  private last: Command | undefined;
  private open: Open | null = null;

  add(event: PacingEvent): void {
    switch (event.kind) {
      case "request":
        this.open = { request: event.t, prev: this.last, posts: [] };
        return;
      case "post":
        this.post(event.id, event.deadlineAt);
        return;
      case "reply":
        this.reply(event);
        return;
      case "choice":
        this.choice(event);
        return;
      case "ready":
        this.ready(event.t);
        return;
      case "command":
        this.command(event);
        return;
      case "resolved":
      case "settled":
        this.mark(event.id, event.kind, event.t);
        return;
    }
  }

  private choice({ t, computer }: Extract<PacingEvent, { kind: "choice" }>): void {
    if (!computer) return;
    this.open ??= { request: t, prev: this.last, posts: [] };
    this.open.choice = t;
  }

  private ready(t: number): void {
    if (this.open?.choice !== undefined) this.open.ready ??= t;
  }

  private post(id: number, deadlineAt: number | null): void {
    const post: Post = { deadlineAt, scored: 0, skipped: 0 };
    this.posts.set(id, post);
    this.open?.posts.push(post);
  }

  private reply({ id, t, scored, skipped }: Extract<PacingEvent, { kind: "reply" }>): void {
    const post = this.posts.get(id);
    if (post) Object.assign(post, { reply: t, scored, skipped });
  }

  private mark(id: number, kind: "resolved" | "settled", t: number): void {
    const command = this.commands.get(id);
    if (command) command[kind] = t;
  }

  private command(event: CommandEvent): void {
    this.last = { computer: event.computer, start: event.t };
    this.commands.set(event.id, this.last);
    if (!event.computer || !this.open) return;
    const decided = decide(this.open, event);
    if (decided) this.found.push(decided);
    this.open = null;
  }
}

export function decisions(events: readonly PacingEvent[]): Decision[] {
  const timeline = new Timeline();
  for (const event of events) timeline.add(event);
  return timeline.found;
}

const quantile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;
};
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const ms = (value: number) => String(Math.round(value));
const spread = (values: number[]) => `${ms(quantile(values, 0.5))} / ${ms(quantile(values, 0.9))}`;
const share = (count: number, total: number) => `${(100 * count / Math.max(1, total)).toFixed(1)}%`;

function perTurn(rows: Decision[], pick: (row: Decision) => number): number[] {
  const turns = new Map<string, number>();
  for (const row of rows) turns.set(row.turn, (turns.get(row.turn) ?? 0) + pick(row));
  return [...turns.values()];
}

export function summaryLines(name: string, rows: Decision[]): string[] {
  const searched = rows.filter((row) => row.searched);
  const line = (label: string, values: number[]) => `| ${label} | ${spread(values)} | ${ms(mean(values))} |`;
  const turns = perTurn(rows, () => 1).length;
  return [
    `### ${name}: ${String(rows.length)} decisions, ${String(searched.length)} searched, ${String(turns)} turns`,
    "",
    `Cut by the deadline: ${share(searched.filter((row) => row.cut).length, searched.length)} of searches. Playouts per search: ${mean(searched.map((row) => row.playouts)).toFixed(1)}.`,
    "",
    "| ms | median / p90 | mean |",
    "| --- | --- | --- |",
    line("engine: command to resolved", rows.map((row) => row.engine)),
    line("next request after its own command resolved", rows.flatMap((row) => row.afterOwn ?? [])),
    line("next request after the other coach's command resolved", rows.flatMap((row) => row.afterOther ?? [])),
    line("animation: command to board still", rows.map((row) => row.animation)),
    line("search (request to choice), searched only", searched.map((row) => row.search)),
    line("search hidden behind the animation", searched.map((row) => row.hidden)),
    line("search after the board went still", searched.map((row) => row.seen)),
    line("beat: choice and board still to the next command", rows.map((row) => row.beat)),
    line("wait after the board went still, per decision", rows.map((row) => row.wait)),
    line("search after the board went still, per turn", perTurn(rows, (row) => row.seen)),
    line("wait after the board went still, per turn", perTurn(rows, (row) => row.wait)),
    "",
  ];
}

function readEvents(dir: string): PacingEvent[] {
  const lines = readFileSync(path.join(dir, "events.jsonl"), "utf8").trim().split("\n");
  return parseJson(`[${lines.join(",")}]`, pacingEvents);
}

function printSummaries(dirs: string[]): void {
  for (const dir of dirs) {
    const rows = decisions(readEvents(dir));
    console.log(summaryLines(path.basename(dir), rows).join("\n"));
  }
}

const [script, ...dirs] = process.argv.slice(1);
if (script === fileURLToPath(import.meta.url)) printSummaries(dirs);
