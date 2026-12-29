import { expect, type Page } from "@playwright/test";

export async function confirmPregame(page: Page): Promise<void> {
  const confirm = page.getByRole("button", {
    name: "Confirm — no purchases",
    exact: true,
  });
  const toss = page.getByRole("button", { name: "FLIP COIN", exact: true });
  const keep = page.getByRole("button", { name: "Keep it for later", exact: true });
  await expect(confirm.or(toss).or(keep)).toBeVisible({ timeout: 45_000 });
  for (let i = 0; i < 2 && (await keep.isVisible()); i++) {
    await keep.click();
    await page.waitForTimeout(1500);
  }
  await expect(confirm.or(toss)).toBeVisible({ timeout: 45_000 });
  if (await confirm.isVisible()) await confirm.click();
  await page.waitForTimeout(1500);
  if (await keep.isVisible()) await keep.click();
  await expect(toss).toBeVisible({ timeout: 15_000 });
}
