import { promisify } from "node:util";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { pickTeam } from "../../../e2e/support/teamSelect";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { buildAllSeedTeams } from "../../../src/seeding/teamFixtures";
import type { ShapedServer } from "./server";

export interface Device {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly deviceScaleFactor: number;
  readonly cpuSlowdown: number;
  readonly touch: boolean;
}

export interface StepTiming {
  readonly step: string;
  readonly readyMs: number;
  readonly blockedMs: number;
  readonly longestTaskMs: number;
  readonly megabytes: number;
  readonly requests: number;
}

const HOME = /Human Founders/;
const COMPUTER = /Green Bay Smackers/;
const PICKING_MS = 4000;
const SLOWEST_MS = 600_000;
const SMOOTH_TASK_MS = 50;
const WATCH_PAGE = `globalThis.watch = { marks: { opened: 0 }, tasks: [] };
new PerformanceObserver((list) => {
  for (const { startTime, duration } of list.getEntries()) globalThis.watch.tasks.push([startTime, duration]);
}).observe({ type: "longtask", buffered: true });
addEventListener("click", () => { globalThis.watch.marks.click = performance.now(); }, true);
const everyLookMoves = () => {
  const looks = Object.entries(globalThis.game?.textures?.list ?? {}).filter(([key]) => key.startsWith("look:"));
  return looks.length > 0 && looks.every(([, texture]) => texture.has("dodge/s/0"));
};
let loading = false;
const look = () => {
  const { marks } = globalThis.watch;
  if (document.querySelector('[data-testid="pitch-sevens"]')) marks.menu ??= performance.now();
  if (document.querySelector('[data-testid="match-loading"]')) loading = true;
  else if (loading) marks.pitch ??= performance.now();
};
new MutationObserver(look).observe(document, { childList: true, subtree: true });
setInterval(() => {
  const { marks } = globalThis.watch;
  if (marks.pitch && everyLookMoves()) marks.moving ??= performance.now();
}, 50);`;
const longTask = z.tuple([z.number(), z.number()]);
const watched = z.object({ marks: z.record(z.string(), z.number()), tasks: z.array(longTask) });
const pause = promisify(setTimeout);

async function openDevice(browser: Browser, device: Device): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: device.deviceScaleFactor,
    hasTouch: device.touch,
    isMobile: device.touch,
    reducedMotion: "no-preference",
  });
  await context.addInitScript({ content: WATCH_PAGE });
  await context.addInitScript((teams: string) => {
    localStorage.setItem("bloodbowl_teams", teams);
  }, JSON.stringify(buildAllSeedTeams()));
  const page = await context.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate: device.cpuSlowdown });
  return { context, page };
}

interface Step {
  readonly name: string;
  readonly from: string;
  readonly to: string;
  act?(): Promise<unknown>;
}

async function timed(page: Page, server: ShapedServer, step: Step): Promise<StepTiming> {
  const before = { ...server.traffic };
  await step.act?.();
  await page.waitForFunction(`globalThis.watch?.marks.${step.to} !== undefined`, null, { timeout: SLOWEST_MS });
  const { bytes, requests } = server.traffic;
  const report: string = await page.evaluate("JSON.stringify(globalThis.watch)");
  const { marks, tasks } = parseJson(report, watched);
  const from = marks[step.from] ?? 0;
  const to = marks[step.to] ?? 0;
  const durations = tasks.filter(([startTime]) => startTime >= from && startTime <= to).map(([, duration]) => duration);
  return {
    step: step.name,
    readyMs: to - from,
    blockedMs: durations.reduce((sum, duration) => sum + duration - SMOOTH_TASK_MS, 0),
    longestTaskMs: Math.max(0, ...durations),
    megabytes: (bytes - before.bytes) / 1e6,
    requests: requests - before.requests,
  };
}

async function pickTeams(page: Page): Promise<void> {
  await page.goto(new URL("/select-team", page.url()).href);
  await pickTeam(page, "Home", HOME);
  await page.getByRole("radio", { name: /Versus computer/ }).click();
  await pickTeam(page, "Computer", COMPUTER);
  await pause(PICKING_MS);
}

export async function journey(browser: Browser, device: Device, server: ShapedServer): Promise<StepTiming[]> {
  const { context, page } = await openDevice(browser, device);
  const steps: StepTiming[] = [];
  const run = async (step: Step) => {
    const timing = await timed(page, server, step);
    console.log(JSON.stringify(timing));
    steps.push(timing);
  };
  try {
    for (const visit of ["first", "return"]) {
      await run({ name: `${visit} visit: menu`, from: "opened", to: "menu", act: () => page.goto(server.url) });
      await pickTeams(page);
      const startMatch = () => page.getByRole("button", { name: /Start Game/ }).click();
      await run({ name: `${visit} match: pitch`, from: "click", to: "pitch", act: startMatch });
      await run({ name: `${visit} match: every animation`, from: "pitch", to: "moving" });
    }
    return steps;
  } finally {
    await context.close();
  }
}
