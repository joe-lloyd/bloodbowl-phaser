// @ts-nocheck
import { test as base } from "@playwright/test";
import { handsOnPad } from "../fullgame/padHands";
export * from "@playwright/test";
export const test = base.extend({
  page: async ({ page }, use, info) => {
    const lines = [];
    const hands = await handsOnPad(page, (line) => lines.push(line));
    await use(page);
    const holes = hands.holes();
    console.log(`PADTEST ${info.status} ${info.title}\n${holes.map((h) => "   " + h).join("\n")}`);
  },
});
