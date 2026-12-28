import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
const [threads, units, ...runs] = process.argv.slice(2);
const once = (t, a, b) => { if (t.split(a).length !== 2) throw new Error("patch: " + a.slice(0, 60)); return t.replace(a, () => b); };
const banner = { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' };
for (const name of ["dealt", "own"]) {
  const r = `zz-${name}`; rmSync(r, { recursive: true, force: true }); mkdirSync(r);
  for (const d of ["src", "scripts"]) cpSync(d, `${r}/${d}`, { recursive: true });
  for (const f of ["package.json", "tsconfig.json"]) cpSync(f, `${r}/${f}`);
  if (name === "own") {
    const f = `${r}/src/simulation/ai/workerSearchCoach.ts`;
    writeFileSync(f, once(readFileSync(f, "utf8"), "    jobs.filter(({ index }) => index % pool.workers.length === slot)\n", `    jobs.filter(
      ({ job, index }) =>
        Math.floor(
          ((job.option * seeds.length + Math.floor(index / indices.length)) *
            pool.workers.length) /
            jobs.length
        ) === slot
    )
`));
  }
  cpSync("zzpool.ts", `${r}/zzpool.ts`);
  const common = { bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "error", banner };
  await build({ ...common, entryPoints: [`${r}/zzpool.ts`], outfile: `${r}/main.mjs` });
  await build({ ...common, entryPoints: [`${r}/src/simulation/ai/searchThread.ts`], outfile: `${r}/worker.mjs` });
}
for (const run of runs) for (const name of ["dealt", "own"]) {
  const r = spawnSync(process.execPath, ["--max-old-space-size=3000", `zz-${name}/main.mjs`, run, threads, units], { env: { ...process.env, ZZ_WORKER: path.resolve(`zz-${name}/worker.mjs`) }, encoding: "utf8" });
  console.log(name.padEnd(6), r.stdout.trim() || r.stderr.slice(-1500));
}
