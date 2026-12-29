import { expect, test } from "@playwright/test";
import { Pad } from "../support/pad";

test("Name a team with a controller: clear the field, type on the screen and close the keyboard", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  await page.goto("/build-team/new-team");
  await page.getByTestId("roster-choice-Human").click();
  await page.getByLabel("Go to section").selectOption("Details");
  const name = page.getByTestId("team-name");
  await name.fill("Old name");
  const keyboard = page.getByTestId("pad-keyboard");
  const press = async (key: string) => {
    await pad.bumpTo(keyboard.getByRole("button", { name: key, exact: true }));
    await pad.press("a");
  };

  await pad.wake();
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
});
