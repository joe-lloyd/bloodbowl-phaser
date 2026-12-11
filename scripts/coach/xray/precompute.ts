import { fork } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseJson } from "../../../src/boundary/json";
import { weightBounds } from "../../../src/simulation/ai/weights";
import {
  type WeightName,
  xrayBoardSchema,
  xrayFileSchema,
} from "../../../training/boundary/schemas";
import { type XrayEntry, XRAY_BOARDS } from "./boards";
import { hardResults } from "./hard";
import {
  type Parts,
  WEIGHT_KEYS,
  declarationOf,
  heatMaps,
  pickStrip,
  pitchOf,
  priceOptions,
  splitParts,
} from "./pricing";

const { values } = parseArgs({
  options: {
    workers: { type: "string", default: "4" },
    samples: { type: "string", default: "8" },
    out: { type: "string", default: "sim-results/xray.json" },
    commit: { type: "string", default: "unknown" },
    shard: { type: "string" },
  },
});

const STRIPS = 8;
const MATTERS = 0.05;
const samples = Number(values.samples);

function weightsThatMatter(
  parts: Parts,
  keys: readonly string[]
): WeightName[] {
  const size = new Map<WeightName, number>();
  for (const k of keys)
    for (const name of WEIGHT_KEYS)
      size.set(
        name,
        Math.max(size.get(name) ?? 0, Math.abs(parts[k]?.[name] ?? 0))
      );
  return [...size]
    .filter(([, most]) => most >= MATTERS)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
}

async function boardData(entry: XrayEntry) {
  const pos = await declarationOf(await entry.build());
  if (!pos) return null;
  const options = priceOptions(pos, {});
  const keys = options.map((o) => o.key);
  const all = await splitParts({ pos, overrides: {}, names: WEIGHT_KEYS });
  const parts = Object.fromEntries(keys.map((k) => [k, all[k] ?? {}]));
  const matter = weightsThatMatter(parts, keys.slice(0, 8));
  const tunable = matter.filter((name) => new Set(weightBounds(name)).size > 1);
  const state = pos.game.ctx.gameService.getState();
  return {
    id: entry.id,
    title: entry.title,
    group: entry.group,
    gameType: state.gameType ?? "sevens",
    turn: state.turn.turnNumber,
    half: state.turn.isHalf2 ? 2 : 1,
    pitch: pitchOf(pos),
    options,
    parts,
    matter,
    strips: Object.fromEntries(
      tunable.slice(0, STRIPS).map((name) => [name, pickStrip({ pos, name })])
    ),
    heat: heatMaps(pos, {}),
    hard: await hardResults(pos, samples),
    samples,
  };
}

async function runShard(shard: string, out: string) {
  const [k, n] = shard.split("/").map(Number);
  const mine = XRAY_BOARDS.filter((_, i) => i % (n ?? 1) === k);
  const boards = [];
  for (const entry of mine) {
    const started = Date.now();
    const data = await boardData(entry);
    console.error(
      `${entry.id}: ${data ? "done" : "not a declaration"} in ${String(Date.now() - started)} ms`
    );
    if (data) boards.push(data);
  }
  writeFileSync(out, JSON.stringify(boards));
}

const finished = (child: ReturnType<typeof fork>) =>
  new Promise<void>((resolve, reject) => {
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`A shard stopped with ${String(code)}`));
    });
  });

async function runAll(out: string) {
  const workers = Math.min(4, Number(values.workers));
  mkdirSync(path.dirname(out), { recursive: true });
  const files = Array.from(
    { length: workers },
    (_, k) => `${out}.${String(k)}`
  );
  await Promise.all(
    files.map((file, k) =>
      finished(
        fork(fileURLToPath(import.meta.url), [
          "--shard",
          `${String(k)}/${String(workers)}`,
          "--out",
          file,
          "--samples",
          String(samples),
        ])
      )
    )
  );
  const order = new Map(XRAY_BOARDS.map((entry, i) => [entry.id, i]));
  const boards = files
    .flatMap((file) =>
      parseJson(readFileSync(file, "utf8"), xrayBoardSchema.array())
    )
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  for (const file of files) rmSync(file);
  const file = xrayFileSchema.parse({
    commit: values.commit,
    computedAt: new Date().toISOString(),
    boards,
  });
  writeFileSync(out, JSON.stringify(file));
  console.error(`${String(boards.length)} boards written to ${out}`);
}

if (values.shard) await runShard(values.shard, values.out);
else await runAll(values.out);
