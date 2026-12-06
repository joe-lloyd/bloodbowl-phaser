import type { Page } from "@playwright/test";
import type { BrowserTestBridge } from "../../src/testing/browserBridge";

type CameraWindow = typeof globalThis & {
  __bbTestBridge?: BrowserTestBridge;
};

export async function cameraState(page: Page) {
  const state = await page.evaluate(() => {
    const w: CameraWindow = globalThis;
    return w.__bbTestBridge?.cameraState();
  });
  if (!state) throw new Error("No live match camera");
  return state;
}
