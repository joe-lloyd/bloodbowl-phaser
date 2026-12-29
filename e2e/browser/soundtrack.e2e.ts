import { expect, test } from "../support/padTest";

test("the music player stays put when the clock rolls over and playback changes", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto("/music");
  const player = page.getByRole("region", { name: "Player" });
  const seek = player.getByRole("slider", { name: "Seek" });
  await expect(seek).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(player.getByRole("combobox")).toHaveCount(0);
  await seek.fill("59.95");
  await expect(seek).toHaveAttribute("aria-valuetext", "0:59");
  const volume = player.getByRole("slider", { name: "Listening volume" });
  const clock = player.locator("time").first();
  const bounds = () => Promise.all([clock.boundingBox(), seek.boundingBox(), volume.boundingBox()]);
  const before = await bounds();
  await seek.press("ArrowRight");
  await expect(clock).toHaveText("1:00");
  expect(await bounds()).toEqual(before);
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await player.getByRole("button", { name: "Pause" }).click();
  expect(await bounds()).toEqual(before);
});
