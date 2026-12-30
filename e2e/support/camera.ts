import type { Page } from "@playwright/test";

export async function cameraState(page: Page) {
  const state = await page.evaluate(() => globalThis.__bbTestBridge?.cameraState());
  if (!state) throw new Error("No live match camera");
  return state;
}
