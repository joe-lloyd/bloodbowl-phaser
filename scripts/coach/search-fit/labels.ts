import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { choiceKey } from "../disagreements/describe";
import { readMinedFile, readPositions } from "../disagreements/schema";
import { type Lesson } from "../disagreements/teacher";
import { type Labels, type Pair } from "./model";
import { type Logged } from "./schema";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    positions: { type: "string", default: "sim-results/disagreements/positions.jsonl" },
    samples: { type: "string", default: "64" },
    out: { type: "string", default: "sim-results/search-fit/tg11.jsonl" },
  },
});

const samples = Number(values.samples);

function pairsOf(lesson: Lesson, keys: readonly string[]): Pair[] {
  const pairs: Pair[] = [];
  for (const [i, a] of lesson.options.entries())
    for (const [j, b] of lesson.options.entries()) {
      const [hi, lo] = [keys[i], keys[j]];
      if (j <= i || hi === undefined || lo === undefined || hi === lo) continue;
      pairs.push({ hi, lo, gap: a.mean - b.mean, se: Math.sqrt((a.sd ** 2 + b.sd ** 2) / samples) });
    }
  return pairs;
}

function labelsOf(lesson: Lesson): Labels {
  const keys = lesson.options.map((option) => choiceKey(option.choice));
  const means: Record<string, number> = {};
  for (const [k, key] of keys.entries()) if (!(key in means)) means[key] = lesson.options[k]?.mean ?? 0;
  const rival = keys[lesson.best];
  const planner = keys[0];
  const fresh = lesson.se > 0 && rival && planner && rival !== planner ? { hi: rival, lo: planner, gap: lesson.gap, se: lesson.se } : null;
  const plain = pairsOf(lesson, keys).filter((p) => !fresh || !((p.hi === fresh.hi && p.lo === fresh.lo) || (p.hi === fresh.lo && p.lo === fresh.hi)));
  return { means, pairs: fresh ? [fresh, ...plain] : plain };
}

const lessons = new Map(
  positionals
    .flatMap((file) => readMinedFile(file))
    .flatMap(({ seed, gameType, lessons: taught }) =>
      taught.map((lesson, k): [string, { gameType: string; lesson: Lesson }] => [`${String(seed)}/${String(k)}`, { gameType, lesson }])
    )
);

const out: string[] = [];
for (const position of readPositions(values.positions)) {
  const id = `${String(position.seed)}/${String(position.lesson)}`;
  const found = lessons.get(id);
  if (!found) continue;
  const logged: Logged = {
    id,
    seed: position.seed,
    gameType: found.gameType,
    us: position.us,
    save: position.save,
    labels: labelsOf(found.lesson),
    hard: null,
    options: [],
  };
  out.push(JSON.stringify(logged));
}
writeFileSync(values.out, `${out.join("\n")}\n`);
console.log(`${String(out.length)} boards labelled from ${String(lessons.size)} lessons into ${values.out}`);
