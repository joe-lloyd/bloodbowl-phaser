import { expect, test } from "@playwright/test";
import { Pad } from "../support/pad";

test("Name a team with a controller: jump to a section, clear the name, type a new one, then go on with real keys", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  await page.goto("/build-team/new-team");
  await page.getByTestId("roster-choice-Human").click();
  await pad.wake();
  await pad.bumpTo(page.getByLabel("Go to section"));
  await pad.press("a");
  const sections = page.getByTestId("pad-options");
  await pad.bumpTo(sections.getByRole("button", { name: "Details" }));
  await pad.pressWhile("a", sections);
  await expect(page).toHaveURL(/#details$/);

  const name = page.getByTestId("team-name");
  await name.fill("Old name");
  const keyboard = page.getByTestId("pad-keyboard");
  const press = async (key: string) => {
    await pad.bumpTo(keyboard.getByRole("button", { name: key, exact: true }));
    await pad.press("a");
  };

  await pad.bumpTo(name);
  await pad.press("a");
  await expect(keyboard).toBeVisible();
  await pad.holdUntil("x", () => expect(name).toHaveValue(""));
  await press("G");
  await press("o");
  await pad.press("y");
  await press("O");
  await press("n");
  await press("x");
  await pad.press("x");
  await expect(name).toHaveValue("Go On");
  await pad.pressWhile("b", keyboard);
  await expect(name).toHaveValue("Go On");
  await expect(name).toHaveAttribute("data-pad-focus", "");

  await expect
    .poll(async () => {
      if (!(await keyboard.isVisible())) await pad.press("a");
      return keyboard.isVisible();
    })
    .toBe(true);
  await page.keyboard.press("1");
  await expect(keyboard).toBeHidden();
  await page.keyboard.press("2");
  await expect(name).toHaveValue("Go On12");
});
