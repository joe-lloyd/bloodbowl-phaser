import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = `${process.env.HTMLIFY_BASE}bloodbowl/controller-2026-12-29/`;
mkdirSync("check-out", { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1500, height: 1100 }, colorScheme: "light" });
const range = await context.request.get(`${base}controller.mp4`, { headers: { Range: "bytes=1000-1999" } });
console.log("range", range.status(), range.headers()["content-type"]);
for (const [name, width] of [["desktop", 1500], ["phone", 390]]) {
  const page = await context.newPage();
  const bad = [];
  page.on("response", (r) => { if (r.status() >= 400) bad.push(`${String(r.status())} ${r.url().split("/").pop()}`); });
  page.on("pageerror", (e) => bad.push(String(e)));
  await page.setViewportSize({ width, height: 1100 });
  await page.goto(`${base}index.html`);
  await page.waitForFunction(() => document.querySelector("video").readyState >= 1, null, { timeout: 30_000 }).catch(() => bad.push("no metadata"));
  const result = await page.evaluate(async () => {
    const v = document.querySelector("video");
    v.muted = true;
    await v.play();
    await new Promise((r) => setTimeout(r, 1500));
    const moving = v.currentTime > 0.2;
    const land = async (t) => { v.currentTime = t; await new Promise((r) => v.addEventListener("seeked", r, { once: true })); return Math.abs(v.currentTime - t) < 0.5; };
    const forward = await land(110), back = await land(20);
    const jumps = [];
    for (const button of document.querySelectorAll("[data-at]")) {
      button.click();
      await new Promise((r) => setTimeout(r, 900));
      const off = v.currentTime - Number(button.dataset.at);
      jumps.push(off > -0.1 && off < 2 && !v.paused);
    }
    v.pause();
    return { seconds: v.duration, moving, forward, back, jumps, paused: v.paused, overflow: document.documentElement.scrollWidth - innerWidth, background: getComputedStyle(document.body).backgroundColor };
  }).catch((e) => String(e).slice(0, 300));
  console.log(name, JSON.stringify(result), "failed:", bad.join(", ") || "none");
  await page.screenshot({ path: `check-out/${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });
  await page.close();
}
await browser.close();
