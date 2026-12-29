import { expect, type Locator, type Page, test } from "../support/padTest";
import { z } from "zod";
import type { FixturePartner } from "../../src/boundary/fixturePartner";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";
import { OnlinePage } from "../support/pages/online";
import { withTwoPages } from "../../__tests__/utils/e2e-helpers";

test.describe.configure({ mode: "serial", timeout: 240_000 });

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

async function signInWith(page: Page, teams: unknown[]): Promise<void> {
  await page.goto("/");
  await page.evaluate((stored) => {
    localStorage.setItem("bloodbowl_teams", stored);
  }, JSON.stringify(teams));
  const online = new OnlinePage(page);
  await online.signIn();
  await online.uploadLocalTeams();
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

const signedInUser = z.tuple([z.object({ value: z.object({ uid: z.string() }) })], z.unknown());

async function uidOf(page: Page): Promise<string> {
  const stored: unknown = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const opened = indexedDB.open("firebaseLocalStorageDb");
        opened.addEventListener("error", () => { reject(new Error("no Firebase auth store")); });
        opened.addEventListener("success", () => {
          const read = opened.result
            .transaction("firebaseLocalStorage")
            .objectStore("firebaseLocalStorage")
            .getAll();
          read.addEventListener("success", () => { resolve(read.result); });
        });
      })
  );
  return signedInUser.parse(stored)[0].value.uid;
}

async function rememberLastGame(page: Page, uid: string, partner: FixturePartner): Promise<void> {
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [`bloodbowl_fixture_partner_${uid}`, JSON.stringify(partner)] as const
  );
}

function ownTeams(prefixes: readonly string[], stamp: string) {
  const names = prefixes.map((name) => `${name} ${stamp}`);
  const rosters = [RosterName.HUMAN, RosterName.ORC];
  const teams = names.map((name, index) =>
    dehydrateTeam(createReadyMadeTeam(rosters[index % 2] ?? RosterName.HUMAN, name, 0x2255aa + index))
  );
  return { names, teams };
}

async function signInAsFriends(joe: Page, dad: Page, teams: unknown[]): Promise<void> {
  await signInWith(joe, teams);
  await dad.goto("/");
  await new OnlinePage(dad).signIn();
  await befriend(joe, dad);
}

async function hostOnline(page: Page, fixture: Locator): Promise<string> {
  await fixture.getByRole("button", { name: "Host online" }).click();
  const lobbyCode = page.getByTestId("lobby-code");
  await expect(lobbyCode).toHaveAttribute("data-code", /^[A-Z0-9]{6}$/, { timeout: 30_000 });
  return (await lobbyCode.getAttribute("data-code")) ?? "";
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
  const { names, teams } = ownTeams(["Alpha", "Bravo", "Charlie", "Delta"], stamp);
  await withTwoPages(browser, async (joe, dad) => {
    await signInAsFriends(joe, dad, teams);

    await knockoutOf(joe, names, `Family Cup ${stamp}`);
    const code = await hostOnline(joe, joe.getByRole("article").filter({ hasText: names[0] ?? "" }));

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

test("the coach who played the last game joins the next one as soon as the host opens it @online", async ({
  browser,
}) => {
  const stamp = String(Date.now()).slice(-6);
  const { names, teams } = ownTeams(["Echo", "Foxtrot", "Golf", "Hotel"], stamp);
  await withTwoPages(browser, async (joe, dad) => {
    await signInAsFriends(joe, dad, teams);
    const joeUid = await uidOf(joe);
    const dadUid = await uidOf(dad);

    await knockoutOf(joe, names, `Family Cup ${stamp}`);
    const cup = new URL(joe.url()).pathname;
    const competitionId = cup.split("/").at(-1) ?? "";
    const since = Date.now();
    await rememberLastGame(joe, joeUid, { competitionId, uid: dadUid, name: "Dad", waits: false, since });
    await rememberLastGame(dad, dadUid, { competitionId, uid: joeUid, name: "Joe", waits: true, since });

    await dad.goto(cup);
    await expect(dad.getByText("Waiting for Joe to open the next game.")).toBeVisible({ timeout: 30_000 });
    await shot(dad, "guest-waiting");

    const code = await hostOnline(joe, joe.getByRole("article").filter({ hasNotText: names[0] ?? "" }));

    await expect(dad.getByTestId("lobby-code")).toHaveAttribute("data-code", code, { timeout: 30_000 });
    await expect(dad.getByText("Locked for this fixture")).toBeVisible();
    const guestTeam = await seatedTeam(dad, "Guest");
    await expect(joe.getByText(`Guest · ${guestTeam}`)).toBeVisible({ timeout: 30_000 });
    expect(guestTeam).not.toBe(await seatedTeam(joe, "Host"));
    await shot(dad, "guest-followed-into-next-lobby");
  });
});
