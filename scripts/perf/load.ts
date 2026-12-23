import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser } from "@playwright/test";
import { journey, type Device, type StepTiming } from "./load/journey";
import { type Hosting, selfSigned, type Shape, shapedServer } from "./load/server";

interface Profile {
  readonly device: Device;
  readonly shape: Shape;
}

type Row = Record<string, string | number>;

const PROFILES: Readonly<Record<string, Profile>> = {
  phone: {
    device: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, cpuSlowdown: 4, touch: true },
    shape: { megabits: 20, latencyMs: 60 },
  },
  desktop: {
    device: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, cpuSlowdown: 1, touch: false },
    shape: { megabits: 100, latencyMs: 20 },
  },
};

const { values: flags } = parseArgs({
  options: {
    dist: { type: "string", default: "dist" },
    profile: { type: "string", default: "phone,desktop" },
    runs: { type: "string", default: "3" },
    label: { type: "string", default: "run" },
    out: { type: "string", default: "perf-results/load" },
  },
});

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const upper = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const lower = sorted[Math.ceil(sorted.length / 2) - 1] ?? 0;
  return (lower + upper) / 2;
}

function summary(profile: string, runs: readonly StepTiming[][]): Row[] {
  return (runs[0] ?? []).map(({ step }, index) => {
    const middle = (pick: (timing: StepTiming) => number) =>
      median(runs.map((run) => run[index]).filter((timing) => timing !== undefined).map((timing) => pick(timing)));
    return {
      profile,
      step,
      seconds: Number((middle((t) => t.readyMs) / 1000).toFixed(2)),
      blockedSeconds: Number((middle((t) => t.blockedMs) / 1000).toFixed(2)),
      longestTaskMs: Math.round(middle((t) => t.longestTaskMs)),
      megabytes: Number(middle((t) => t.megabytes).toFixed(1)),
      requests: middle((t) => t.requests),
    };
  });
}

async function oneRun(browser: Browser, hosting: Hosting, { device, shape }: Profile): Promise<StepTiming[]> {
  const server = await shapedServer(hosting, shape);
  try {
    return await journey(browser, device, server);
  } finally {
    server.close();
  }
}

async function measured(browser: Browser, hosting: Hosting, name: string): Promise<Row[]> {
  const profile = PROFILES[name];
  if (!profile) throw new Error(`--profile must be ${Object.keys(PROFILES).join(" or ")}, not ${name}`);
  const runs: StepTiming[][] = [];
  for (let run = 0; run < Number(flags.runs); run += 1) runs.push(await oneRun(browser, hosting, profile));
  return summary(name, runs);
}

const hosting = { root: path.resolve(flags.dist), netlifyToml: readFileSync("netlify.toml", "utf8"), identity: selfSigned() };
const browser = await chromium.launch({ args: [hosting.identity.trustFlag] });
const rows: Row[] = [];
try {
  for (const name of flags.profile.split(",")) rows.push(...(await measured(browser, hosting, name)));
} finally {
  await browser.close();
}
console.table(rows);
mkdirSync(flags.out, { recursive: true });
writeFileSync(path.join(flags.out, `${flags.label}.json`), JSON.stringify(rows, null, 2));
