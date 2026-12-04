import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parseMatchSave } from "../../../src/boundary/matchSave";
import { type GameType } from "../../../src/game/variants/gameTypes";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { readBoard } from "../../../src/simulation/ai/board";
import { plannerWeights } from "../../../src/simulation/ai/planner";
import { shortlist } from "../../../src/simulation/ai/search";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { PLANNER } from "./boards";
import { type ActionKind, type Choice, choiceOf } from "./describe";
import { type Position, readMinedFile, readPositions } from "./schema";
import { type Lesson } from "./teacher";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    positions: { type: "string", default: "sim-results/disagreements/positions.jsonl" },
    samples: { type: "string", default: "64" },
    out: { type: "string", default: "sim-results/disagreements/repriced.json" },
  },
});

type Verdict = "best" | "noise" | "worse" | "unknown";
const GROUPS = ["move-to-blitz", "block-to-blitz", "blitz-to-blitz", "control", "other"] as const;
type Group = (typeof GROUPS)[number];
const HALVES = ["tune", "held-out"] as const;
type Half = (typeof HALVES)[number];

interface Repriced {
  seed: number;
  lesson: number;
  gameType: GameType;
  half: Half;
  group: Group;
  before: Verdict;
  after: Verdict;
  was: ActionKind;
  now: ActionKind;
  chose: string;
  change: number | null;
}

const choiceKey = ({ kind, intent, from, aim }: Choice) =>
  `${kind}|${intent}|${String(from.x)},${String(from.y)}|${aim ? `${String(aim.x)},${String(aim.y)}` : "-"}`;

function topOf({ options }: Lesson): number {
  let top = 0;
  for (const [k, option] of options.entries()) if (option.mean > (options[top]?.mean ?? -Infinity)) top = k;
  return top;
}

const samples = Number(values.samples);

const indexOf = (lesson: Lesson, choice: Choice) =>
  lesson.options.findIndex((option) => choiceKey(option.choice) === choiceKey(choice));

function changeOf(lesson: Lesson, choice: Choice): number | null {
  const mine = lesson.options[indexOf(lesson, choice)];
  const old = lesson.options[0];
  return mine && old ? mine.mean - old.mean : null;
}

function verdictOf(lesson: Lesson, choice: Choice): Verdict {
  const k = indexOf(lesson, choice);
  if (k < 0) return "unknown";
  const top = topOf(lesson);
  if (k === top) return "best";
  if (k === 0) return lesson.clear ? "worse" : "noise";
  const mine = lesson.options[k];
  const best = lesson.options[top];
  if (!mine || !best) return "unknown";
  return best.mean - mine.mean <= 2 * Math.sqrt((mine.sd ** 2 + best.sd ** 2) / samples) ? "noise" : "worse";
}

function groupOf(lesson: Lesson): Group {
  const planner = lesson.options[0]?.choice.kind;
  const search = lesson.options[lesson.best]?.choice.kind;
  if (lesson.clear && search === "blitz") {
    if (planner === "move") return "move-to-blitz";
    if (planner === "block") return "block-to-blitz";
    if (planner === "blitz") return "blitz-to-blitz";
  }
  return topOf(lesson) === 0 && planner !== "blitz" ? "control" : "other";
}

async function plannerChoice(position: Position): Promise<Choice | null> {
  const game = new HeadlessGame({ matchSave: parseMatchSave(position.save), lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  const [first] = shortlist({ game, point }, plannerWeights({ game, point }, PLANNER), 1);
  return first ? choiceOf(readBoard(game, position.us), first.activation) : null;
}

interface Taught {
  lesson: Lesson;
  gameType: GameType;
}

const taught = new Map(
  positionals
    .flatMap((file) => readMinedFile(file))
    .flatMap(({ seed, gameType, lessons }) =>
      lessons.map((lesson, k): [string, Taught] => [`${String(seed)}/${String(k)}`, { lesson, gameType }])
    )
);

async function reprice(position: Position): Promise<Repriced | null> {
  const found = taught.get(`${String(position.seed)}/${String(position.lesson)}`);
  const before = found?.lesson.options[0]?.choice;
  const after = await plannerChoice(position);
  if (!found || !before || !after) return null;
  const { lesson, gameType } = found;
  return {
    seed: position.seed,
    lesson: position.lesson,
    gameType,
    half: Math.floor(position.seed / 4) % 2 === 0 ? "tune" : "held-out",
    group: groupOf(lesson),
    before: verdictOf(lesson, before),
    after: verdictOf(lesson, after),
    was: before.kind,
    now: after.kind,
    chose: choiceKey(after),
    change: changeOf(lesson, after),
  };
}

const share = (rows: readonly Repriced[], test: (row: Repriced) => boolean) =>
  `${(rows.length === 0 ? 0 : (100 * rows.filter((row) => test(row)).length) / rows.length).toFixed(1)}%`;

const agrees = (verdict: Verdict) => verdict === "best" || verdict === "noise";

function meanChange(rows: readonly Repriced[]): string {
  const changes = rows.flatMap((row) => (row.change === null ? [] : [row.change]));
  const n = Math.max(1, changes.length);
  const mean = changes.reduce((sum, v) => sum + v, 0) / n;
  const spread = Math.sqrt(changes.reduce((sum, v) => sum + (v - mean) ** 2, 0) / Math.max(1, n - 1));
  return `${mean >= 0 ? "+" : ""}${mean.toFixed(4)} ±${((1.96 * spread) / Math.sqrt(n)).toFixed(4)}`;
}

function line(label: string, rows: readonly Repriced[]): string {
  return [
    label.padEnd(24),
    String(rows.length).padStart(5),
    share(rows, (row) => agrees(row.before)).padStart(7),
    share(rows, (row) => agrees(row.after)).padStart(7),
    share(rows, (row) => row.after === "best").padStart(7),
    share(rows, (row) => row.after === "unknown").padStart(7),
    share(rows, (row) => row.was === "blitz").padStart(7),
    share(rows, (row) => row.now === "blitz").padStart(7),
    meanChange(rows).padStart(17),
  ].join(" ");
}

function table(rows: readonly Repriced[]): string[] {
  const out = [`${"group".padEnd(24)}     n  before   after    best unknown blitzed blitzes   touchdown change`];
  for (const half of HALVES) {
    const halved = rows.filter((row) => row.half === half);
    for (const group of GROUPS) out.push(line(`${group} ${half}`, halved.filter((row) => row.group === group)));
    out.push(line(`all ${half}`, halved));
  }
  out.push(line("all", rows));
  return out;
}

const rows: Repriced[] = [];
for (const position of readPositions(values.positions)) {
  const row = await reprice(position);
  if (row) rows.push(row);
}
writeFileSync(values.out, JSON.stringify(rows));
console.log(table(rows).join("\n"));
