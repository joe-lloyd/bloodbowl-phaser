import { expect, type Page, test } from "@playwright/test";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";
import { OnlinePage } from "../support/pages/online";
import { withTwoPages } from "../../__tests__/utils/e2e-helpers";

test.describe.configure({ mode: "serial", timeout: 240_000 });

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

async function signInWith(page: Page, teams: unknown[]): Promise<void> {
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/");
  await page.evaluate((stored) => {
    localStorage.setItem("bloodbowl_teams", stored);
  }, JSON.stringify(teams));
  await new OnlinePage(page).signIn();
}

async function befriend(host: Page, guest: Page): Promise<void> {
  await guest.goto("/friends");
  const code = guest.getByTestId("friend-code");
  await expect(code).toHaveAttribute("data-code", /^[A-Z0-9]{8}$/, { timeout: 30_000 });
  await host.goto("/friends");
  await host.getByLabel("Friend code").fill((await code.getAttribute("data-code")) ?? "");
  await host.getByRole("button", { name: "Send request" }).click();
  await guest.getByRole("button", { name: "Accept" }).click();
  await expect(host.getByRole("button", { name: "Invite to game" })).toBeVisible({ timeout: 30_000 });
}

async function seatedTeam(page: Page, seat: "Host" | "Guest"): Promise<string> {
  const line = (await page.getByText(new RegExp(`^${seat} · `)).textContent()) ?? "";
  return line.split(" · ", 2)[1] ?? "";
}

async function knockoutOf(page: Page, names: readonly string[], title: string): Promise<void> {
  await page.goto("/tournaments/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(title);
  await page.getByRole("button", { name: /Next · Rules/ }).click();
  await page.getByRole("button", { name: /Next · Entrants/ }).click();
  for (const name of names) await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: /Next · Review/ }).click();
  await page.getByRole("button", { name: "Generate competition" }).click();
  await expect(page).toHaveURL(/\/tournaments\/tournament-/, { timeout: 30_000 });
}

test("a coach hosts a semi-final of his own four-team knockout for a friend and swaps sides in the lobby @online", async ({
  browser,
}) => {
  const stamp = String(Date.now()).slice(-6);
  const names = ["Alpha", "Bravo", "Charlie", "Delta"].map((name) => `${name} ${stamp}`);
  const rosters = [RosterName.HUMAN, RosterName.ORC, RosterName.HUMAN, RosterName.ORC];
  const teams = names.map((name, index) =>
    dehydrateTeam(createReadyMadeTeam(rosters[index] ?? RosterName.HUMAN, name, 0x2255aa + index))
  );
  await withTwoPages(browser, async (joe, dad) => {
    await signInWith(joe, teams);
    await dad.goto("/");
    await new OnlinePage(dad).signIn();
    await befriend(joe, dad);

    await knockoutOf(joe, names, `Family Cup ${stamp}`);
    const semi = joe.getByRole("article").filter({ hasText: names[0] ?? "" });
    await semi.getByRole("button", { name: "Host online" }).click();
    const lobbyCode = joe.getByTestId("lobby-code");
    await expect(lobbyCode).toHaveAttribute("data-code", /^[A-Z0-9]{6}$/, { timeout: 30_000 });
    const code = (await lobbyCode.getAttribute("data-code")) ?? "";

    await joe.getByRole("button", { name: "Invite friend" }).click();
    await joe.getByRole("button", { name: "Invite", exact: true }).click();
    await dad.goto("/");
    await dad.getByTestId("match-invite").getByRole("button", { name: "Join" }).click();
    await expect(dad.getByTestId("lobby-code")).toHaveAttribute("data-code", code, { timeout: 30_000 });

    const hostTeam = await seatedTeam(joe, "Host");
    const guestTeam = await seatedTeam(joe, "Guest");
    await expect(dad.getByText("Locked for this fixture")).toBeVisible();
    await shot(joe, "host-before-swap");

    await joe.getByRole("button", { name: "Swap sides" }).click();
    await expect(dad.getByText(`Host · ${guestTeam}`)).toBeVisible({ timeout: 30_000 });
    await expect(dad.getByText(`Guest · ${hostTeam}`)).toBeVisible({ timeout: 30_000 });
    await expect(joe.getByText(`Guest · ${hostTeam}`)).toBeVisible({ timeout: 30_000 });

    await dad.getByRole("button", { name: "Ready!" }).click();
    await joe.getByRole("button", { name: "Ready!" }).click();
    await expect(joe.getByRole("button", { name: "Start Match" })).toBeEnabled({ timeout: 30_000 });
    await expect(joe.getByRole("button", { name: "Swap sides" })).toBeHidden();
    await shot(joe, "host-ready-after-swap");
    await shot(dad, "guest-ready-after-swap");
  });
});
