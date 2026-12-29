import { expect, type Locator, type Page, test } from "../support/padTest";
import { OnlinePage } from "../support/pages/online";
import { hostLobby, withTwoPages } from "../../__tests__/utils/e2e-helpers";

test.describe.configure({ mode: "serial", timeout: 180_000 });

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) });

async function listedInOpenGames(page: Page, code: string): Promise<Locator> {
  await page.goto("/");
  await page.getByRole("button", { name: "Open games" }).click();
  const listed = page.locator(
    `[data-testid="open-game"][data-code="${code}"]`
  );
  await expect(listed).toBeVisible({ timeout: 30_000 });
  return listed;
}

test("a host opens a lobby and a stranger joins it from Open games @online", async ({
  browser,
}) => {
  await withTwoPages(browser, async (hostPage, guestPage) => {
    const { code } = await hostLobby(hostPage);
    const open = hostPage.getByRole("checkbox", { name: "List in open games" });
    await open.click();
    await expect(open).toBeChecked();
    await shot(hostPage, "host-open-lobby");

    await guestPage.goto("/");
    await new OnlinePage(guestPage).signIn();
    const listed = await listedInOpenGames(guestPage, code);
    await shot(guestPage, "guest-open-games");
    await listed.getByRole("button", { name: "Join" }).click();

    await expect(guestPage.getByTestId("lobby-code")).toHaveAttribute(
      "data-code",
      code,
      { timeout: 30_000 }
    );
    await expect(guestPage).toHaveURL(new RegExp(`/online/lobby/${code}$`));
    await guestPage.reload();
    await expect(guestPage.getByTestId("lobby-code")).toHaveAttribute(
      "data-code",
      code,
      { timeout: 30_000 }
    );
    await expect(hostPage.getByText("Open seat", { exact: true })).toBeHidden();
    await expect(
      hostPage.getByRole("checkbox", { name: "List in open games" })
    ).toBeHidden();
  });
});

test("a host who leaves takes the lobby off Open games @online", async ({
  browser,
}) => {
  await withTwoPages(browser, async (hostPage, guestPage) => {
    const { code } = await hostLobby(hostPage);
    await hostPage.getByRole("checkbox", { name: "List in open games" }).click();

    await guestPage.goto("/");
    await new OnlinePage(guestPage).signIn();
    const listed = await listedInOpenGames(guestPage, code);

    await hostPage.getByRole("button", { name: "Leave", exact: true }).click();
    await hostPage.getByRole("button", { name: "Keep open" }).click();
    await expect(listed).toBeHidden({ timeout: 15_000 });
  });
});

test("a host who abandons the lobby closes it for the guest @online", async ({
  browser,
}) => {
  await withTwoPages(browser, async (hostPage, guestPage) => {
    const { code } = await hostLobby(hostPage);
    const guest = new OnlinePage(guestPage);
    await guestPage.goto("/");
    await guest.signIn();
    await guest.joinGame(code);
    await guest.expectInLobby(code);

    await hostPage.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(hostPage.getByTestId("leave-lobby-dialog")).toBeVisible();
    await shot(hostPage, "host-abandon-dialog");
    await hostPage.getByRole("button", { name: "Close lobby" }).click();

    await expect(hostPage).toHaveURL(/\/$/, { timeout: 15_000 });
    await expect(
      guestPage.getByRole("heading", { name: "Lobby closed" })
    ).toBeVisible({
      timeout: 15_000,
    });
  });
});
