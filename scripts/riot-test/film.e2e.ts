import { test } from "@playwright/test";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = "e2e-results/riot"; mkdirSync(OUT, { recursive: true });
const MODES = (process.env["MODES"] ?? "now,fours,teams,all,pitch").split(",");
const VIEWS = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 720 } } as const;
for (const view of (process.env["VIEWS"] ?? "phone,desktop").split(",") as (keyof typeof VIEWS)[]) for (const seed of (process.env["SEED"] ?? "7").split("+")) for (const mode of MODES)
  test(`${view} ${mode} ${seed}`, async ({ browser }) => {
    test.setTimeout(170_000);
    const phone = view === "phone";
    const c = await browser.newContext({ viewport: VIEWS[view], deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone, baseURL: test.info().project.use.baseURL!, reducedMotion: "no-preference" });
    const page = await c.newPage(); const note = (t: string) => { appendFileSync(`${OUT}/report.txt`, `${view} ${mode} ${seed} | ${t}\n`); };
    page.on("pageerror", (e) => { note(`PAGE ERROR ${e.message.slice(0, 200)}`); });
    page.on("console", (m) => { if (/DiceTray|panick/.test(m.text())) note(m.text().slice(0, 200)); });
    await page.addInitScript((s) => { let x = s; Math.random = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; }; }, Number(seed));
    await page.goto("/"); await page.waitForTimeout(500);
    const dir = `${OUT}/${view}-${mode}-${seed}`; mkdirSync(dir, { recursive: true });
    const cdp = await c.newCDPSession(page); let n = 0; const times: number[] = []; let skip = false;
    cdp.on("Page.screencastFrame", (f) => { void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); if (skip) return; times.push(f.metadata.timestamp ?? 0); writeFileSync(`${dir}/${String(n++).padStart(5, "0")}.jpg`, Buffer.from(f.data, "base64")); });
    await page.goto(`/kickoff-playground?event=gutter-street.riot&kicking=team1&team1=Black+Orc&team2=Human&riot=${mode}&seed=${seed}`);
    await page.waitForFunction(() => globalThis.__bbTestBridge?.snapshot() != null, null, { timeout: 60000 });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, maxWidth: phone ? 780 : 1280, maxHeight: phone ? 1688 : 720 });
    await page.evaluate(() => { const w = globalThis as any; w.__riot = { from: 0, landed: 0, to: 0, play: 0 }; w.eventBus.on("ui:diceThrow", (e: any) => { if (!/^Riot!/.test(e.rollType)) return; if (e.stage === "thrown" && !w.__riot.from) w.__riot.from = Date.now(); if (e.stage === "landed" && !w.__riot.landed) w.__riot.landed = Date.now(); if (e.stage === "done") w.__riot.to = Date.now(); }); w.eventBus.on("phaseChanged", (e: any) => { if (e.phase === "PLAY") w.__riot.play = Date.now(); }); });
    const t0 = Date.now(); let first = 0, calm = 0;
    while (Date.now() - t0 < 75_000) {
      const s = await page.evaluate(() => { const b = globalThis.__bbTestBridge!, m = globalThis.__rustMatch!; const r = b.events().filter((e: any) => e.name === "diceRolled" || /diceRoll$/i.test(e.name)).map((e: any) => e.data).filter((d: any) => /^Riot!/.test(d?.rollType ?? "")); return { phase: b.snapshot().phase, pending: (b.pendingDecision() as any)?.type ?? null, names: [...new Set(b.events().map((e: any) => e.name))], calm: m.host.isCaughtUp() && m.host.isAtRest(), rolls: r.map((d: any) => d.total) }; });
      if (!first && s.rolls.length) first = Date.now();
      if ((s.phase === "PLAY" || s.pending) && s.calm && (first || Date.now() - t0 > 25000)) { if (++calm > 4) { note(`rolls ${s.rolls.join(" ")} | first roll to play ${((Date.now() - first) / 1000).toFixed(1)}s, ${s.phase} ${s.pending} ${first ? "" : s.names.join(",")}`); break; } } else calm = 0;
      await page.waitForTimeout(250);
    }
    if (calm <= 4) note("never settled"); await page.screenshot({ path: `${OUT}/${view}-${mode}-${seed}-end.jpg`, type: "jpeg", quality: 60 }); skip = true; await cdp.send("Page.stopScreencast"); await page.waitForTimeout(300);
    const cut = await page.evaluate(() => (globalThis as any).__riot); note(`dice ${((cut.to - cut.from) / 1000).toFixed(1)}s, dice to play ${((cut.play - cut.from) / 1000).toFixed(1)}s`);
    const a = Math.max(0, times.findLastIndex((t) => t * 1000 < cut.from - 1000)), z = times.findIndex((t) => t * 1000 > cut.play + 300); const end = z < 0 ? times.length : z;
    writeFileSync(`${dir}/poster.txt`, String((cut.landed / 1000 - times[a]! + 0.6).toFixed(2)));
    writeFileSync(`${dir}/list.txt`, times.slice(a, end).map((t, j) => [t, j + a] as const).map(([t, i]) => `file '${String(i).padStart(5, "0")}.jpg'\nduration ${Math.max(0.001, (i + 1 < end ? times[i + 1]! : t + 0.5) - t).toFixed(4)}`).join("\n") + "\n");
    await c.close();
  });
