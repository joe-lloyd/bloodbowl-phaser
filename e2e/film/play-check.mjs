import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = `${process.env.HTMLIFY_BASE}bloodbowl/controller-2026-12-29/`;
mkdirSync("check-out", { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1500, height: 1100 }, colorScheme: "light" });
const range = await context.request.get(`${base}controller.mp4`, { headers: { Range: "bytes=1000-1999" } });
console.log("range", range.status(), range.headers()["content-type"]);
for (const run of [1, 2]) {
  const fresh = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1500, height: 1100 } });
  const page = await fresh.newPage();
  await page.goto(`${base}index.html`);
  const times = await page.evaluate(async () => {
    const v = document.querySelector("video");
    v.muted = true;
    const from = performance.now();
    const seen = [];
    void v.play();
    for (let i = 0; i < 16; i++) { await new Promise((r) => setTimeout(r, 500)); seen.push([Math.round(performance.now() - from), +v.currentTime.toFixed(2), v.readyState]); }
    const q = v.getVideoPlaybackQuality();
    return { seen, frames: q.totalVideoFrames, dropped: q.droppedVideoFrames };
  });
  console.log("run", run, JSON.stringify(times));
  await fresh.close();
}
await browser.close();
