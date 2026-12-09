import type { BrowserContext, Page } from "@playwright/test";
import { appendFileSync } from "node:fs";
import { GameApp } from "../support/pages/game";
import type { GameSnapshot } from "../../src/headless/serialization";
import type { BridgeTeam } from "../../src/testing/browserBridge";
import type { Recorder } from "../fullgame/driver";

const SEARCH_WORKERS = 3;
export const CLICK_TIMEOUT_MS = 1000;
const MAX_MISSED_CLICKS = 60;
let missedClicks = 0;

export interface BotLogin {
  email: string;
  password: string;
}

export async function prepareBotPages(
  context: BrowserContext,
  login: BotLogin
): Promise<void> {
  await context.addInitScript(
    ({ login, cores }) => {
      globalThis.__houseBotLogin = login;
      localStorage.setItem("bb-house-bot", "1");
      Object.defineProperty(navigator, "hardwareConcurrency", { value: cores });
    },
    { login, cores: SEARCH_WORKERS + 1 }
  );
}

async function press(page: Page, name: RegExp): Promise<boolean> {
  const button = page.getByRole("button", { name }).first();
  if (!(await button.isVisible().catch(() => false))) return false;
  try {
    await button.click({ timeout: CLICK_TIMEOUT_MS });
    missedClicks = 0;
    return true;
  } catch {
    missedClicks++;
    if (missedClicks >= MAX_MISSED_CLICKS)
      throw new Error(`${name.source} stayed visible but took no click`);
    return false;
  }
}

type Ending =
  | { ending: "finished" }
  | { ending: "conceded"; concededBy: string }
  | { ending: "opponent left" }
  | { ending: "crash"; error: string };

interface Seen {
  teams: readonly BridgeTeam[];
  snapshot: GameSnapshot | null;
  crashed: boolean;
}

function sides({ teams, snapshot }: Seen) {
  return teams.map((team) => ({
    team: team.name,
    roster: team.rosterName,
    coach: team.coachName,
    score: snapshot?.score[team.id] ?? 0,
  }));
}

function fullTimeEnding({ teams, snapshot }: Seen): Ending {
  const result = snapshot?.result;
  if (!result || result.reason === "completed") return { ending: "finished" };
  const conceding = teams.find(({ id }) => id === result.concedingTeamId);
  return { ending: "conceded", concededBy: conceding?.name ?? "unknown" };
}

async function answerPrompt(page: Page, rec: Recorder): Promise<boolean> {
  if (await press(page, /^End Match$/)) {
    rec.log("the other coach ended the match");
    return true;
  }
  return (
    (await press(page, /^READY — ROLL WEATHER$/)) ||
    (await press(page, /^ON TO THE COIN TOSS$/)) ||
    (await press(page, /^READY — FLIP COIN$/)) ||
    (await press(page, /^RECEIVE$/))
  );
}

async function playMatch(
  page: Page,
  rec: Recorder,
  seen: Seen
): Promise<"full time" | "ended"> {
  const app = new GameApp(page);
  for (;;) {
    await page.waitForTimeout(250);
    if (seen.crashed) throw new Error("the bot's page crashed");
    if (!page.url().includes("/online/play/")) return "ended";
    if (await answerPrompt(page, rec)) continue;
    const snapshot = await app.bridge.snapshot().catch(() => null);
    if (!snapshot) continue;
    seen.snapshot = snapshot;
    if (seen.teams.length === 0) seen.teams = await app.bridge.teams();
    if (snapshot.phase === "GAME_OVER") return "full time";
  }
}

async function leaveFullTime(page: Page, rec: Recorder) {
  await page.waitForTimeout(3000);
  for (let k = 0; k < 20; k++) {
    if (await press(page, /^Roll MVP D6$/)) {
      await page.waitForTimeout(1200);
      continue;
    }
    if (await press(page, /^Confirm and assign SPP$/)) {
      await page.waitForTimeout(1500);
      continue;
    }
    if (await press(page, /^Continue to Main Menu$/)) return;
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(500);
  }
  await rec.shot(page, "stuck-at-full-time");
  rec.log("could not leave full time; going back to the menu");
}

export async function playAndRecord(
  page: Page,
  rec: Recorder,
  file: string
): Promise<void> {
  const code = page.url().split("/").pop() ?? "";
  const startedAt = new Date().toISOString();
  const seen: Seen = { teams: [], snapshot: null, crashed: false };
  page.once("crash", () => {
    seen.crashed = true;
  });
  const record = (ending: Ending) => {
    const line = { code, startedAt, endedAt: new Date().toISOString(), ...ending, teams: sides(seen) };
    appendFileSync(file, `${JSON.stringify(line)}\n`);
    rec.log(`match ${code} result: ${JSON.stringify(line)}`);
  };
  let end: "full time" | "ended";
  try {
    end = await playMatch(page, rec, seen);
  } catch (error) {
    record({ ending: "crash", error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
  if (end === "ended") {
    record({ ending: "opponent left" });
    return;
  }
  record(fullTimeEnding(seen));
  await leaveFullTime(page, rec);
}
