import { Buffer } from "node:buffer";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { snapshotHash } from "../../../src/simulation/runMatch";
import { openTrace } from "../catalogue-study/replay";
import { watchRolls } from "./rolls";
import { FEATURES, viewOf } from "./scene";

const say = console.info;
console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", default: "sim-results/roll-worth" },
    shard: { type: "string", default: "0/1" },
  },
});
const [shard = 0, shards = 1] = values.shard.split("/").map(Number);

const views: Uint8Array[] = [];
const surprises: Float32Array[] = [];
const games: { pair: string; leg: number; score: [number, number]; rolls: number }[] = [];

async function collectGame(run: number, file: string): Promise<void> {
  const { recording, game } = openTrace(file);
  const seen: number[] = [];
  const thrown: number[] = [];
  watchRolls(game, (scene, roll) => {
    const surprise = Number(roll.success) - roll.chance;
    seen.push(...viewOf(scene, roll));
    thrown.push(roll.side === 0 ? surprise : -surprise);
  });
  for (const { command } of recording.steps) await game.execute(command);
  if (snapshotHash(game.snapshot()) !== recording.final.hash)
    throw new Error(`${file} replayed to another end; collect in the tree that played it`);
  const [, pair = "", leg = ""] = /^(.*)-(\d+)\.json\.gz$/.exec(path.basename(file)) ?? [];
  views.push(Uint8Array.from(seen));
  surprises.push(Float32Array.from(thrown));
  games.push({ pair: `${String(run)}/${pair}`, leg: Number(leg), score: recording.final.score, rolls: thrown.length });
}

for (const [index, run] of positionals.entries()) {
  const traces = readdirSync(path.join(run, "traces")).filter((name) => name.endsWith(".json.gz"));
  for (const [i, name] of traces.sort().entries())
    if (i % shards === shard) await collectGame(index, path.join(run, "traces", name));
  say(`run ${String(index + 1)} of ${String(positionals.length)}: ${String(games.length)} games`);
}

const out = path.join(values.out, String(shard));
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "views.u8"), Buffer.concat(views));
writeFileSync(path.join(out, "surprises.f32"), Buffer.concat(surprises.map(({ buffer }) => Buffer.from(buffer))));
writeFileSync(path.join(out, "games.json"), JSON.stringify({ features: Object.keys(FEATURES), games }));
