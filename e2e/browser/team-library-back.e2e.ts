import { expect, test } from "@playwright/test";

test("Build a second team from the grid card and step back through the editor sections", async ({ page }) => {
  await page.goto("/build-team");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("link", { name: /Build a team/ }).click();
  await page.getByTestId("roster-choice-Dwarf").click();
  await page.getByRole("button", { name: /Save draft/ }).click();
  await expect(page).toHaveURL(/\/build-team$/);

  const grid = page.locator(".mn-grid");
  await expect(grid.locator(":scope > *")).toHaveCount(2);
  const addCard = grid.locator(":scope > *").first();
  await expect(addCard).toContainText("Build a team");
  await expect(page.locator(".mn-library-head").getByRole("link", { name: /Build a team/ })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("library-grid.png") });

  await addCard.getByRole("link").click();
  const rosterTabs = page.getByRole("tablist", { name: "Roster categories" });
  await page.getByRole("tab", { name: "Additional", exact: true }).click();
  await expect(page).toHaveURL(/\/build-team\/new-team#additional$/);
  await page.getByRole("tab", { name: "Standard", exact: true }).click();
  await page.getByTestId("roster-choice-Orc").click();

  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await expect(page).toHaveURL(/\/build-team\/new-team#hire$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("New Team");
  await expect(page.getByRole("combobox", { name: "Roster", exact: true })).toHaveValue("Orc");
  await page.getByLabel("Go to section").selectOption("Details");
  await expect(page).toHaveURL(/#details$/);
  await page.screenshot({ path: test.info().outputPath("editor-details.png") });

  await page.goBack();
  await expect(page).toHaveURL(/#hire$/);
  await expect(page.getByRole("heading", { name: "Available hires" })).toBeInViewport();
  await page.goBack();
  await expect(rosterTabs).toBeVisible();
  await expect(tab("Standard")).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(page).toHaveURL(/#hire$/);
  await expect(page.getByRole("heading", { name: "Available hires" })).toBeInViewport();
  await expect(page.getByRole("combobox", { name: "Roster", exact: true })).toHaveValue("Orc");
});

test("The editor's back control returns to the Secret teams tab where the roster was picked", async ({ page }) => {
  await page.goto("/build-team/new-team");
  await page.getByRole("tab", { name: "Secret teams", exact: true }).click();
  await expect(page).toHaveURL(/\/build-team\/new-team#secret$/);
  const cards = page.getByRole("list", { name: "Playable secret rosters" }).getByRole("listitem");
  const last = cards.last().locator("[data-testid^='roster-choice-']");
  await last.scrollIntoViewIfNeeded();
  const scroller = page.getByTestId("menu-main");
  const before = await scroller.evaluate((node) => node.scrollTop);
  expect(before).toBeGreaterThan(200);

  await last.click();
  await expect(page).toHaveURL(/\/build-team\/new-team#hire$/);
  await page.getByRole("button", { name: "Back to rosters" }).click();

  await expect(page).toHaveURL(/\/build-team\/new-team#secret$/);
  await expect(page.getByRole("tab", { name: "Secret teams", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => scroller.evaluate((node) => node.scrollTop)).toBeCloseTo(before, -1);
});

test("Picking a roster paints the editor at the top without showing the picker at the top first", async ({ page }) => {
  await page.goto("/build-team/new-team#secret");
  const choice = page
    .getByRole("list", { name: "Playable secret rosters" })
    .getByRole("listitem")
    .last()
    .locator("[data-testid^='roster-choice-']");
  await choice.scrollIntoViewIfNeeded();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const sampler = await page.evaluateHandle(() => {
    const scroller = document.querySelector("[data-testid='menu-main']");
    const frames: { picker: boolean; top: number }[] = [];
    const done = new Promise<typeof frames>((resolve) => {
      const sample = () => {
        const picker = document.querySelector("[aria-label='Roster categories']") !== null;
        frames.push({ picker, top: scroller?.scrollTop ?? -1 });
        if (frames.filter((frame) => !frame.picker).length >= 3) resolve(frames);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    return { done };
  });

  await choice.click();
  const frames = await sampler.evaluate(({ done }) => done);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await expect(page).toHaveURL(/#hire$/);
  const pickerFrames = frames.filter((frame) => frame.picker);
  const editorFrames = frames.filter((frame) => !frame.picker);
  const pickerTop = pickerFrames[0]?.top ?? 0;
  expect(pickerTop).toBeGreaterThan(200);
  expect(pickerFrames.map((frame) => frame.top)).toEqual(pickerFrames.map(() => pickerTop));
  expect(editorFrames.map((frame) => frame.top)).toEqual(editorFrames.map(() => 0));
});
