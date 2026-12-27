import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fork } from "node:child_process";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import path from "node:path";
const TYPES = ["sevens", "gutter-bowl", "street-bowl", "beach-bowl"];
const WIDE = 10, DEPTH = 120;
const [part, units, workers] = process.argv.slice(2, 5).map(Number);
const out = process.argv[5], me = process.argv[6];
const once = (text, from, to) => {
  if (text.split(from).length !== 2) throw new Error(`found ${text.split(from).length - 1}: ${from.slice(0, 70)}`);
  return text.replace(from, () => to);
};
if (me === undefined) {
  rmSync("zz-t", { recursive: true, force: true });
  mkdirSync("zz-t");
  for (const d of ["src", "scripts"]) cpSync(d, `zz-t/${d}`, { recursive: true });
  for (const f of ["package.json", "tsconfig.json"]) cpSync(f, `zz-t/${f}`);
  const file = "zz-t/src/simulation/ai/search.ts";
  let s = readFileSync(file, "utf8");
  s = once(s, `  let sampleAt = 0;
  const play: PlaySamples<T> = async (alive, count) => {
    if (count === 0) return [];
    const seeds = Array.from({ length: count }, () =>
      sampleSeed(base, sampleAt++)
    );
    const rows = await playouts(
      playoutRound(context, alive, { seeds, deadlineAt })
    );
`, `  let sampleAt = 0;
  const extra = ((context as any).extra ?? []) as T[];
  const wide = [...options, ...extra];
  const every = wide.map((option) => unplayed(option));
  const log = (globalThis as any).__tables;
  const t0 = process.cpuUsage();
  const table = await playouts(playoutRound(context, every, { seeds: Array.from({ length: ${DEPTH} }, (_, i) => sampleSeed(base, i)), deadlineAt: undefined }));
  const t1 = process.cpuUsage(t0);
  log.push({ d: !!options[0].activation, n: options.length, us: context.us, ms: Math.round((t1.user + t1.system) / 1000), k: wide.map((o) => o.activation ? (o.activation as any).kind + ":" + (o.activation as any).intent : ""), c: every.map((o) => o.cost), t: table.map((row) => row.map((v) => Math.round(v * 1e5) / 1e5)) });
  const play: PlaySamples<T> = async (alive, count) => {
    if (count === 0) return [];
    const seeds = Array.from({ length: count }, () => sampleAt++);
    const rows = seeds.map((at) => alive.map(({ option }) => table[at]![options.indexOf(option)]!));
`);
  s = once(s, `  const pick = await searchAmong(
    {
      root: { save: game.matchSave(), since: [] },
`, `  const taken = new Set([first, ...rest].map((o) => planIdentity(o.activation)));
  const extra = shortlist(context, w, ${WIDE}).filter((o) => !taken.has(planIdentity(o.activation))).slice(0, ${WIDE} - 1 - rest.length);
  const pick = await searchAmong(
    {
      ...({ extra } as any),
      root: { save: game.matchSave(), since: [] },
`);
  s = once(s, `  const best = await searchAmong(
    { root, us: point.teamId, rng: context.rng, candidates: point.candidates },
`, `  const extra = point.candidates.map((_, i) => i).filter((i) => i !== planned.index).slice(environment.budget.options - 1, ${WIDE} - 1).map((index) => ({ index }));
  const best = await searchAmong(
    { ...({ extra } as any), root, us: point.teamId, rng: context.rng, candidates: point.candidates },
`);
  writeFileSync(file, s);
  mkdirSync("zz-out", { recursive: true });
  await build({ bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "error", banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
    stdin: { contents: readFileSync("zz-rec/unit.ts", "utf8").replaceAll("SRC", "./zz-t"), resolveDir: ".", loader: "ts" }, outfile: "zz-out/unit.mjs" });
  const jobs = Array.from({ length: units * 4 }, (_, i) => i), parts = [], t0 = Date.now();
  let left = workers;
  for (let w = 0; w < workers; w++) {
    const c = fork(process.argv[1], [...process.argv.slice(2, 6), String(w)], { execArgv: ["--single-threaded-gc", "--min-semi-space-size=64", "--max-semi-space-size=64"], stdio: ["ignore", "ignore", "inherit", "ipc"] });
    c.on("message", (m) => { if (m.lines) parts.push(m.lines); c.send(jobs.length ? jobs.shift() : -1); });
    c.on("exit", (code) => { if (code) process.exitCode = code; if (--left === 0) { mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, gzipSync(parts.join(""))); console.log(`part ${part}: ${parts.length} games, ${parts.join("").split("\n").length - 1} searches, ${((Date.now() - t0) / 60000).toFixed(1)} min`); } });
  }
} else {
  console.log = console.info = console.debug = console.warn = () => undefined;
  globalThis.__tables = [];
  const m = await import(pathToFileURL(path.resolve("zz-out/unit.mjs")).href);
  process.on("message", async (at) => {
    if (at < 0) { process.disconnect(); return; }
    globalThis.__tables.length = 0;
    const type = TYPES[at % 4], unit = 300 + (part - 1) * units + Math.floor(at / 4);
    await m.playGame(type, unit, unit % 4, 24);
    process.send({ lines: globalThis.__tables.map((t) => JSON.stringify({ g: `${type}-${unit}`, y: type, ...t }) + "\n").join("") });
  });
  process.send({ ready: true });
}
