// truth.mjs <dir> <workers> <first seed> <matches> <every> <samples> <plays> <weights json>
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
const [dir, workers, first, matches, every, samples, plays, weights] = process.argv.slice(2);
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const bundle = `${dir}/truth.mjs`;
await build({ bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "error", banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' }, entryPoints: ["scripts/zz-death/truth.ts"], outfile: bundle });
const jobs = Array.from({ length: Number(matches) }, (_, i) => Number(first) + i);
const lane = async (w) => { for (let j; (j = jobs.shift()) !== undefined; ) await new Promise((r) => spawn(process.execPath, ["--single-threaded-gc", "--max-old-space-size=1200", bundle, `${dir}/w${w}`, String(j), "1", every, samples, plays, weights], { stdio: ["ignore", "ignore", "inherit"] }).on("exit", r)); };
await Promise.all(Array.from({ length: Number(workers) }, (_, w) => lane(w)));
rmSync(bundle);
