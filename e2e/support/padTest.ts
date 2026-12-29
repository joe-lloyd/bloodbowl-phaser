// @ts-nocheck
import { test as base } from "@playwright/test";
import { handsOnPad } from "../fullgame/padHands";
export * from "@playwright/test";
const open = [];
let patched = false;
export const test = base.extend({
  browser: [async ({ browser }, use) => {
    if (!patched) {
      patched = true;
      const spare = await browser.newContext();
      const proto = Object.getPrototypeOf(spare);
      const newPage = proto.newPage;
      proto.newPage = async function (...args) {
        const page = await newPage.apply(this, args);
        const lines = [];
        const hands = await handsOnPad(page, (line) => lines.push(line));
        open.push(hands);
        return page;
      };
      await spare.close();
    }
    await use(browser);
  }, { scope: "worker" }],
  report: [async ({}, use, info) => {
    open.length = 0;
    await use();
    const holes = open.flatMap((hands) => hands.holes());
    console.log(`PADTEST ${info.status} pads=${open.length} ${info.title}\n${holes.map((h) => "   " + h).join("\n")}`);
  }, { auto: true }],
});
