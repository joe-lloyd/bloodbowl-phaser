import type { Page } from "@playwright/test";

export type SlotRole = "Home" | "Away" | "Computer";

export async function pickTeam(
  page: Page,
  role: SlotRole,
  name: RegExp
): Promise<void> {
  await page.getByRole("button", { name: new RegExp(`^${role}:`) }).click();
  await page.getByRole("dialog").getByRole("button", { name }).first().click();
}
