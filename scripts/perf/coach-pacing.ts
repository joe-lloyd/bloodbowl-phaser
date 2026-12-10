import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { chromium, expect, type Page } from "@playwright/test";
import { type PacingEvent, pacingEvents, probeScript } from "./coach-pacing/protocol";
import { decisions, summaryLines } from "./coach-pacing/summary";

const { values: flags } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:3017" },
    cores: { type: "string", default: "2" },
    minutes: { type: "string", default: "30" },
    seed: { type: "string", default: "1" },
    home: { type: "string", default: "Human Founders" },
    computer: { type: "string", default: "Green Bay Smackers" },
    out: { type: "string", default: `sim-results/coach-pacing/${new Date().toISOString().replaceAll(":", "-")}` },
  },
});

const outDir = path.resolve(flags.out);
const pause = promisify(setTimeout);

async function seedRosters(page: Page): Promise<void> {
  await page.goto("/build-team");
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.reload();
  await page.getByText("Development fixtures", { exact: true }).click();
  await page.getByRole("button", { name: /Seed All Rosters/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("bloodbowl_teams")?.length ?? 0)).toBeGreaterThan(100);
}

async function pickTeam(page: Page, role: string, name: string): Promise<void> {
  await page.getByRole("button", { name: new RegExp(`^${role}:`) }).click();
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(name) }).first().click();
}

async function startMatch(page: Page): Promise<void> {
  await seedRosters(page);
  await page.goto("/select-team");
  await pickTeam(page, "Home", flags.home);
  await page.getByRole("radio", { name: /Versus computer/ }).click();
  await pickTeam(page, "Computer", flags.computer);
  await page.getByRole("radio", { name: "Hard", exact: true }).click();
  await page.getByRole("button", { name: /Start Game/ }).click();
  await page.getByRole("button", { name: "ROLL WEATHER" }).click({ timeout: 120_000 });
  await page.getByRole("button", { name: "ON TO THE COIN TOSS" }).click({ timeout: 15_000 });
  const confirm = page.getByRole("button", { name: "Confirm — no purchases", exact: true });
  const toss = page.getByRole("button", { name: "FLIP COIN", exact: true });
  await expect(confirm.or(toss)).toBeVisible({ timeout: 45_000 });
  if (await confirm.isVisible()) await confirm.click();
  await toss.click({ timeout: 15_000 });
  const receive = page.getByRole("button", { name: /^RECEIVE$/ });
  await pause(3000);
  if (await receive.count()) await receive.first().click();
}

const UI_STEPS = ["ROLL KICK-OFF"];

async function pressUiSteps(page: Page): Promise<void> {
  for (const name of UI_STEPS) {
    const button = page.getByRole("button", { name, exact: true });
    if (await button.isVisible()) await button.click({ timeout: 2000 }).catch(() => undefined);
  }
}

async function noteStall(page: Page): Promise<void> {
  const buttons = await page.getByRole("button").allInnerTexts();
  appendFileSync(path.join(outDir, "stalls.log"), `${new Date().toISOString()} ${JSON.stringify(buttons)}\n`);
  const shot = path.join(outDir, `stall-${Date.now().toString()}.png`);
  await page.screenshot({ path: shot });
}

async function takeEvents(page: Page): Promise<PacingEvent[]> {
  const taken: unknown = await page.evaluate(() => globalThis.__pacing?.events.splice(0) ?? []);
  return pacingEvents.parse(taken);
}

async function collect(page: Page): Promise<PacingEvent[]> {
  const file = path.join(outDir, "events.jsonl");
  const all: PacingEvent[] = [];
  const stopAt = Date.now() + Number(flags.minutes) * 60_000;
  let quietSince = Date.now();
  const fullTime = page.getByRole("button", { name: "CONTINUE TO MAIN MENU" });
  while (Date.now() < stopAt && !(await fullTime.isVisible())) {
    await pause(1000);
    await pressUiSteps(page);
    const taken = await takeEvents(page);
    for (const event of taken) appendFileSync(file, `${JSON.stringify(event)}\n`);
    all.push(...taken);
    if (taken.length === 0 && Date.now() - quietSince > 30_000) await noteStall(page);
    if (taken.length > 0 || Date.now() - quietSince > 30_000) quietSince = Date.now();
    process.stdout.write(`\r${String(decisions(all).length)} computer decisions`);
  }
  return all;
}

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ baseURL: flags.url, viewport: { width: 1280, height: 720 } });
    await context.addInitScript({
      content: probeScript({ cores: Number(flags.cores), seed: Number(flags.seed), computer: flags.computer }),
    });
    const page = await context.newPage();
    page.on("dialog", (dialog) => void dialog.accept());
    page.on("pageerror", (error) => {
      appendFileSync(path.join(outDir, "errors.log"), `${error.message}\n`);
    });
    await startMatch(page);
    await page.evaluate(`import("/scripts/perf/coach-pacing/page.ts")`);
    const rows = decisions(await collect(page));
    const lines = summaryLines(`${flags.cores} cores, seed ${flags.seed}`, rows);
    writeFileSync(path.join(outDir, "summary.md"), `${lines.join("\n")}\n`);
    console.log(`\n${lines.join("\n")}\nWrote ${outDir}`);
  } finally {
    await browser.close();
  }
}

await main();
