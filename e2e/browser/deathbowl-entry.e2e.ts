import { test, expect, type Page } from "@playwright/test";
import { GameBridge } from "../support/pages/bridge";
import { snapshotHash } from "../../src/simulation/runMatch";
import { GamePhase } from "../../src/types/GameState";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { serializeMatchSave } from "../../src/headless/serialization";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { arenaSquad } from "../../src/game/deathbowl/squad";
import { RosterName } from "../../src/types/Team";

const SLOT = "bloodbowl_deathbowl_match_save";
const SEVENS_SLOT = "bloodbowl_local_match_save";
const SEVENS_SAVE = serializeMatchSave(new HeadlessGame({ seed: 7 }).matchSave());

function libraryTeams(): string {
  const ready = arenaSquad(RosterName.HUMAN, "Deathbowl Humans", 0x1e90ff);
  const short = arenaSquad(RosterName.ORC, "Short Orcs", 0x228b22);
  short.players = short.players.slice(0, 6);
  return JSON.stringify([ready, short].map((team) => dehydrateTeam(team)));
}

async function seedTeams(page: Page) {
  await page.goto("/");
  await page.evaluate(
    ([teams, sevens]) => {
      localStorage.clear();
      localStorage.setItem("bloodbowl_teams", teams);
      localStorage.setItem("bloodbowl_local_match_save", sevens);
    },
    [libraryTeams(), SEVENS_SAVE] as const
  );
}

async function pickTheFirstComputerTeams(page: Page) {
  await page.evaluate(() => {
    const random = Math.random.bind(Math);
    let rolls = 0;
    Math.random = () => {
      rolls += 1;
      return location.pathname === "/deathbowl" ? rolls / 1_000_000 : random();
    };
  });
}

async function shoot(page: Page, name: string) {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
}

async function setUpNorth(page: Page) {
  const controls = page.getByTestId("setup-controls");
  await controls.waitFor({ timeout: 120_000 });
  await expect(controls.getByPlaceholder("Formation name…")).toBeHidden();
  await expect(controls.getByRole("button", { name: "SAVE" })).toBeHidden();
  await controls.getByRole("button", { name: "LOAD" }).click();
  const confirm = controls.getByRole("button", { name: "CONFIRM SETUP" });
  await expect(confirm).toBeEnabled({ timeout: 10_000 });
  await confirm.click();
}

async function declineAssists(page: Page) {
  const none = page.getByTestId("cross-assist-none");
  if (await none.isVisible().catch(() => false))
    await none.click({ timeout: 1000 }).catch(() => undefined);
}

interface Round {
  readonly humanId: string;
  readonly played: Set<string>;
}

async function watchTurn(page: Page, bridge: GameBridge, { played }: Round) {
  await declineAssists(page);
  const snapshot = await bridge.snapshot();
  if (snapshot.phase === GamePhase.PLAY) played.add(snapshot.turn.teamId);
  return snapshot;
}

async function playUntilEveryTeamHadATurn(page: Page, bridge: GameBridge, round: Round) {
  await expect(async () => {
    const snapshot = await watchTurn(page, bridge, round);
    const endTurn = page.getByTestId("end-turn");
    if (round.played.size < 4 && snapshot.activeTeamId === round.humanId && (await endTurn.isEnabled().catch(() => false)))
      await endTurn.click({ timeout: 1000 }).catch(() => undefined);
    expect(round.played.size).toBe(4);
  }).toPass({ timeout: 600_000, intervals: [500] });
}

async function humanTurnAtRest(page: Page, bridge: GameBridge, round: Round) {
  await expect(async () => {
    const snapshot = await watchTurn(page, bridge, round);
    expect(snapshot.phase).toBe(GamePhase.PLAY);
    expect(snapshot.activeTeamId).toBe(round.humanId);
    await expect(page.getByTestId("end-turn")).toBeEnabled({ timeout: 500 });
  }).toPass({ timeout: 600_000, intervals: [500] });
}

async function settledHumanTurn(page: Page, bridge: GameBridge, round: Round) {
  let settled: Awaited<ReturnType<GameBridge["snapshot"]>> | undefined;
  let previous = "";
  await expect(async () => {
    await humanTurnAtRest(page, bridge, round);
    const snapshot = await bridge.snapshot();
    const hash = snapshotHash(snapshot);
    const earlier = previous;
    previous = hash;
    expect(snapshot.activeTeamId).toBe(round.humanId);
    expect(hash).toBe(earlier);
    settled = snapshot;
  }).toPass({ timeout: 600_000, intervals: [1500] });
  if (!settled) throw new Error("The human turn never settled.");
  return settled;
}

test("Play Deathbowl: a round against three computer teams, saved and resumed on the way", async ({ page }) => {
  test.setTimeout(1_200_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  page.on("dialog", (dialog) => void dialog.accept());
  await page.setViewportSize({ width: 1280, height: 800 });
  await seedTeams(page);

  await page.goto("/");
  await page.getByTestId("pitch-deathbowl").click();
  await expect(page).toHaveURL(/\/deathbowl$/);
  await pickTheFirstComputerTeams(page);
  await page.getByRole("button", { name: /Short Orcs/ }).click();
  await expect(page.getByTestId("deathbowl-entry")).toContainText("DB-D1");
  await expect(page.getByRole("button", { name: /Start Match/ })).toBeDisabled();
  await shoot(page, "lobby-blocked");
  await page.getByRole("button", { name: /Deathbowl Humans/ }).click();
  await expect(page.getByTestId("deathbowl-entry")).toContainText("Ready to enter");
  await shoot(page, "lobby");
  await page.getByRole("button", { name: /Start Match/ }).click();
  await expect(page).toHaveURL(/\/deathbowl\/play$/);

  const bridge = new GameBridge(page);
  await bridge.waitForReady(120_000);
  const opening = await bridge.snapshot();
  const round: Round = { humanId: opening.teams[0]?.id ?? "", played: new Set() };
  await setUpNorth(page);
  await shoot(page, "setup-done");

  const before = snapshotHash(await settledHumanTurn(page, bridge, round));
  const saved = await page.evaluate((key) => localStorage.getItem(key), SLOT);
  expect(saved).not.toBeNull();

  await page.reload();
  await bridge.waitForReady(120_000);
  await humanTurnAtRest(page, bridge, round);
  const after = snapshotHash(await bridge.snapshot());
  expect(after).toBe(before);
  await expect(page.getByTestId("match-loading")).toHaveCount(0, { timeout: 120_000 });
  await shoot(page, "resumed");

  await playUntilEveryTeamHadATurn(page, bridge, round);
  await shoot(page, "desktop-round");
  await page.setViewportSize({ width: 844, height: 390 });
  await shoot(page, "phone-landscape");
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/");
  await expect(page.getByTestId("resume-local-match")).toContainText("Resume local match");
  await expect(page.getByText("Saved Deathbowl match")).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), SEVENS_SLOT)).toBe(SEVENS_SAVE);
  expect(errors.filter((message) => !message.includes("DB-F2"))).toEqual([]);
});
