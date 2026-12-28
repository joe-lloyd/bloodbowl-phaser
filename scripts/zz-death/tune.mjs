// tune.mjs <dir> <workers> <base json> <sigma> <first seed> <matches>: spreads tune.ts over workers and prints the rows
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, existsSync, rmSync } from "node:fs";
const [dir, workers, base, sigma, first, matches] = process.argv.slice(2);
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const bundle = `${dir}/tune.mjs`;
await build({ bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "error", banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' }, entryPoints: ["scripts/zz-death/tune.ts"], outfile: bundle });
const CHUNK = 5, jobs = Array.from({ length: Math.ceil(Number(matches) / CHUNK) }, (_, i) => Number(first) + i * CHUNK);
const lane = async (w) => { for (let j; (j = jobs.shift()) !== undefined; ) await new Promise((r) => spawn(process.execPath, ["--single-threaded-gc", "--max-old-space-size=900", bundle, `${dir}/w${w}.jsonl`, base, sigma, String(j), String(CHUNK)], { stdio: ["ignore", "ignore", "inherit"] }).on("exit", r)); };
await Promise.all(Array.from({ length: Number(workers) }, (_, w) => lane(w)));
for (let w = 0; w < Number(workers); w++) if (existsSync(`${dir}/w${w}.jsonl`)) process.stdout.write(readFileSync(`${dir}/w${w}.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => `ROW ${l}\n`).join(""));
