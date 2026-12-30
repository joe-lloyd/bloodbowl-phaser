import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { chromium, type Browser, type Page } from "@playwright/test";
import { COACH_DEVICE_OUT } from "./coach-device/vite.config.ts";
import { type CellPlan, type CellProgress, type DeviceInfo, NORMAL_FIXTURES, VAMPIRE_FIXTURES } from "./coach-device/protocol";
import { type CellRun, type PhoneReading, byGameType, summaryTable } from "./coach-device/summary";

const { values: flags } = parseArgs({
  options: {
    serial: { type: "string" },
    port: { type: "string", default: "4317" },
    "devtools-port": { type: "string", default: "9231" },
    declarations: { type: "string", default: "400" },
    cells: { type: "string", default: "normal-8,vampire-8,normal-4,vampire-4" },
    out: { type: "string", default: `sim-results/coach-device/${new Date().toISOString().replaceAll(":", "-")}` },
    "cool-to": { type: "string" },
    "first-cool-to": { type: "string" },
    "max-start": { type: "string" },
    "panel-off": { type: "string" },
    "no-build": { type: "boolean", default: false },
    "compare-rust": { type: "boolean", default: false },
  },
});

const serial = flags.serial ?? "";
const port = Number(flags.port);
const devtoolsPort = Number(flags["devtools-port"]);
const outDir = path.resolve(flags.out);
const pageUrl = `http://localhost:${String(port)}/index.html`;
const pause = promisify(setTimeout);
const celsiusFlag = (value: string | undefined) => (value === undefined ? null : Number(value));
const coolTo = celsiusFlag(flags["cool-to"]);
const firstCoolTo = celsiusFlag(flags["first-cool-to"]) ?? coolTo;
const maxStart = celsiusFlag(flags["max-start"]);
const stop = new AbortController();
process.once("SIGINT", () => {
  stop.abort(new Error("stopped by SIGINT"));
});
process.once("SIGTERM", () => {
  stop.abort(new Error("stopped by SIGTERM"));
});

const cellPlan = (kind: "normal" | "vampire", samples: number): CellPlan => ({
  name: `${kind}-${String(samples)}`,
  compareRust: flags["compare-rust"] && samples === 8,
  samples,
  declarations: Number(flags.declarations),
  fixtures: kind === "normal" ? NORMAL_FIXTURES : VAMPIRE_FIXTURES,
});

const CELLS = new Map(
  [4, 8, 24].flatMap((samples) => [cellPlan("normal", samples), cellPlan("vampire", samples)]).map((cell) => [cell.name, cell])
);

const adb = (...args: string[]) => execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8" });

function reading(): PhoneReading {
  const battery = /temperature: (\d+)/.exec(adb("shell", "dumpsys", "battery"))?.[1];
  const thermal = /Thermal Status: (\d+)/.exec(adb("shell", "dumpsys", "thermalservice"))?.[1];
  return {
    batteryC: battery === undefined ? null : Number(battery) / 10,
    thermalStatus: thermal === undefined ? null : Number(thermal),
  };
}

const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".wasm": "application/wasm",
};

function serve(): Promise<Server> {
  const server = createServer((request, response) => {
    const file = path.join(COACH_DEVICE_OUT, path.normalize(new URL(request.url ?? "/", pageUrl).pathname));
    try {
      if (!file.startsWith(`${COACH_DEVICE_OUT}${path.sep}`)) throw new Error("outside the build");
      const body = readFileSync(file);
      response.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

async function phonePage(browser: Browser): Promise<Page> {
  for (let tries = 0; tries < 60; tries++) {
    const found = browser.contexts().flatMap((context) => context.pages()).find((page) => page.url() === pageUrl);
    if (found) return found;
    await pause(1000);
  }
  throw new Error(`the phone never opened ${pageUrl}`);
}

function requireUnlocked(): void {
  if (adb("shell", "dumpsys", "window").includes("isKeyguardShowing=true"))
    throw new Error("the phone is locked; stopping");
}

async function openPhone(): Promise<{ browser: Browser; page: Page }> {
  requireUnlocked();
  adb("reverse", `tcp:${String(port)}`, `tcp:${String(port)}`);
  adb("forward", `tcp:${String(devtoolsPort)}`, "localabstract:chrome_devtools_remote");
  adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", pageUrl, "com.android.chrome");
  await pause(3000);
  panelOff();
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${String(devtoolsPort)}`);
  const page = await phonePage(browser);
  await page.waitForSelector("body[data-ready=true]", { timeout: 60_000 });
  return { browser, page };
}

function panelOff(): void {
  const command = flags["panel-off"];
  if (command === undefined) return;
  execFileSync("sh", ["-c", command], { stdio: "inherit" });
  requireUnlocked();
}

async function coolDown(target: number | null, limitMinutes: number): Promise<number | null> {
  const giveUpAt = Date.now() + limitMinutes * 60_000;
  let battery = reading().batteryC;
  while (target !== null && battery !== null && battery > target && Date.now() < giveUpAt) {
    process.stdout.write(`\rcooling: battery ${battery.toFixed(1)} °C, waiting for ${target.toFixed(1)} °C`);
    await pause(30_000);
    stop.signal.throwIfAborted();
    battery = reading().batteryC;
  }
  return battery;
}

async function settle(first: boolean): Promise<void> {
  if (!first) {
    await coolDown(coolTo, 20);
    return;
  }
  const battery = await coolDown(firstCoolTo, 30);
  if (maxStart !== null && battery !== null && battery >= maxStart)
    throw new Error(`the battery is still ${battery.toFixed(1)} °C after 30 minutes; check that the screen is off`);
}

function requireHealthy(run: CellRun, progress: CellProgress): void {
  if (progress.error) throw new Error(`cell ${run.name} failed on the phone: ${progress.error}`);
  if (run.rows.length >= 10 && run.rows.every((row) => row.firstRoundScored === 0))
    throw new Error(`no worker answered in ${run.name}'s first ${String(run.rows.length)} searches; reload Chrome and rerun`);
  if (progress.visibility !== "visible")
    throw new Error(`the phone hid the tab during ${run.name}, so Chrome froze its workers; rerun the cell`);
}

async function runCell(page: Page, cell: CellPlan, first: boolean): Promise<CellRun> {
  const rowsFile = path.join(outDir, `rows-${cell.name}.jsonl`);
  await settle(first);
  panelOff();
  requireUnlocked();
  const before = reading();
  const started = Date.now();
  await page.evaluate((plan) => globalThis.__coachDevice?.start(plan), cell);
  const run: CellRun = { name: cell.name, samples: cell.samples, rows: [], before, after: before, workersStarted: 0, games: 0, minutes: 0 };
  for (;;) {
    await pause(5000);
    stop.signal.throwIfAborted();
    const progress = await page.evaluate(() => globalThis.__coachDevice?.take());
    if (!progress) throw new Error("the page lost its timing hook");
    for (const row of progress.rows) appendFileSync(rowsFile, `${JSON.stringify(row)}\n`);
    run.rows.push(...progress.rows);
    Object.assign(run, { workersStarted: progress.workersStarted, games: progress.games });
    requireHealthy(run, progress);
    if (progress.done) break;
    process.stdout.write(`\r${cell.name}: ${String(run.rows.filter((row) => row.kind === "declaration").length)} declarations`);
  }
  return { ...run, after: reading(), minutes: (Date.now() - started) / 60_000 };
}

function report(info: DeviceInfo, runs: CellRun[]): void {
  const lines = [
    `Device: ${info.userAgent}`,
    `navigator.hardwareConcurrency: ${String(info.hardwareConcurrency)}; workers started per cell: ${runs.map((run) => `${run.name} ${String(run.workersStarted)}`).join(", ")}`,
    "",
    summaryTable(runs),
    "",
    ...runs.map((run) => byGameType(run)),
  ];
  writeFileSync(path.join(outDir, "summary.md"), `${lines.join("\n")}\n`);
  writeFileSync(path.join(outDir, "cells.json"), JSON.stringify({ info, runs: runs.map(({ rows: _rows, ...run }) => run) }, null, 2));
  console.log(`\n${lines.join("\n")}\n\nWrote ${outDir}`);
}

async function measure(page: Page): Promise<void> {
  const info = await page.evaluate(() => globalThis.__coachDevice?.info());
  if (!info) throw new Error("the page has no timing hook");
  if (info.visibility !== "visible") throw new Error("the phone's tab is hidden, so Chrome throttles it");
  const runs: CellRun[] = [];
  for (const name of flags.cells.split(",")) {
    const cell = CELLS.get(name);
    if (!cell) throw new Error(`unknown cell ${name}; known: ${[...CELLS.keys()].join(", ")}`);
    runs.push(await runCell(page, cell, runs.length === 0));
    report(info, runs);
  }
}

function unmap(direction: "forward" | "reverse", local: number): void {
  try {
    execFileSync("adb", ["-s", serial, direction, "--remove", `tcp:${String(local)}`], { stdio: "ignore" });
  } catch {
    console.warn(`no adb ${direction} on tcp:${String(local)} to remove`);
  }
}

async function main(): Promise<void> {
  if (!serial) throw new Error("pass --serial <adb serial> of the phone");
  mkdirSync(outDir, { recursive: true });
  if (!flags["no-build"])
    execFileSync("pnpm", ["exec", "vite", "build", "-c", "scripts/perf/coach-device/vite.config.ts"], { stdio: "inherit" });
  const server = await serve();
  let phone: { browser: Browser; page: Page } | null = null;
  try {
    phone = await openPhone();
    await measure(phone.page);
  } finally {
    await phone?.page.close().catch(() => undefined);
    await phone?.browser.close().catch(() => undefined);
    unmap("forward", devtoolsPort);
    unmap("reverse", port);
    server.close();
  }
}

await main();
