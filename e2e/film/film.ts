// @ts-nocheck
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const OUT = "film-out";
const EVERY = Number(process.env["FILM_EVERY"] ?? 4);
const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
const WAY = { "1,-1": [1, 0], "-1,1": [-1, 0], "1,1": [0, 1], "-1,-1": [0, -1], "1,0": [0.75, 0.75], "-1,0": [-0.75, -0.75], "0,1": [-0.75, 0.75], "0,-1": [0.75, -0.75] };

export const SOUND = { song: "iron-drive", muted: false, volume: 1, effects: 1, music: 0, voices: 1, musicalPlays: false };

export async function prepare(page, film) {
  await page.addInitScript(readFileSync("e2e/film/inpage.js", "utf8"));
  await page.addInitScript(([sound, film]) => {
    if (film) window.__film = film;
    localStorage.setItem("bb-sound-settings", JSON.stringify(sound));
    const pad = { b: Array(17).fill(0), a: [0, 0, 0, 0] };
    window.__pad = pad;
    Object.assign(navigator, {
      getGamepads: () => [{ index: 0, id: "Xbox Wireless Controller", connected: true, mapping: "standard", axes: [...pad.a], buttons: pad.b.map((value) => ({ pressed: value > 0.5, touched: value > 0, value })) }],
    });
  }, [SOUND, film ?? null]);
}

export class Film {
  constructor(page, name, { match }) {
    Object.assign(this, { page, name, match, pad: { b: Array(17).fill(0), a: [0, 0, 0, 0] }, states: [], cap: ["", ""], rolling: false, n: 0, frames: 0, notes: [] });
    page.on("pageerror", (e) => this.notes.push(`PAGEERROR ${String(e).slice(0, 300)}`));
  }
  async open() {
    this.cdp = await this.page.context().newCDPSession(this.page);
    await this.page.addStyleTag({ content: "* { cursor: none !important; } .never { display: none !important; }" });
    await this.page.evaluate(() => {
      const panel = document.querySelector("[aria-label='Sandbox topic']")?.closest("section, aside, .hud-panel, [class*='hud-']")?.closest(".pointer-events-auto") ?? document.querySelector("[aria-label='Sandbox topic']")?.closest("div.pointer-events-auto, div.w-full");
      let box = document.querySelector("[aria-label='Sandbox topic']");
      while (box?.parentElement && !/match options/i.test(box.parentElement.textContent)) box = box.parentElement;
      (box ?? panel)?.classList.add("never");
    });
    await this.page.evaluate((match) => { __filmer.plain = !match; __filmer.kick = 0; dispatchEvent(new Event("gamepadconnected")); __clock.start(); }, this.match);
    await this.fast(30);
  }
  async fast(n) { for (let i = 0; i < n; i++) await this.tick(); }
  async roll() {
    mkdirSync(OUT, { recursive: true });
    this.ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(60 / EVERY), "-c:v", "mjpeg", "-i", "-", "-vf", "scale=1920:810:flags=lanczos", "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${OUT}/${this.name}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
    this.audioFrom = await this.page.evaluate(() => __clock.audioNow());
    this.rolling = true;
    this.n = 0;
  }
  async tick() {
    await this.page.evaluate(async ([b, a, match]) => {
      window.__pad.b = b;
      window.__pad.a = a;
      __filmer.t += 1 / 60;
      await __clock.tick(1000 / 60);
      if (match) __filmer.note();
    }, [this.pad.b, this.pad.a, this.match]);
    if (!this.rolling) return;
    if (this.n++ % EVERY !== 0) return;
    const { data } = await this.cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95, optimizeForSpeed: true, clip: { x: 0, y: 0, width: 1600, height: 675, scale: 1 } });
    if (this.frames === 0) writeFileSync(`${OUT}/${this.name}-first.jpg`, Buffer.from(data, "base64"));
    if (!this.ffmpeg.stdin.write(Buffer.from(data, "base64"))) await new Promise((r) => this.ffmpeg.stdin.once("drain", r));
    this.frames++;
    this.states.push({ b: this.pad.b.map((v) => +v.toFixed(2)), a: this.pad.a.map((v) => +v.toFixed(2)), c: this.cap });
  }
  say(title, text) { this.cap = [title, text]; }
  note(text) { this.notes.push(`${(this.n / 60).toFixed(2)} ${text}`); }
  async wait(seconds) { await this.fast(Math.round(seconds * 60)); }
  async tap(name, after = 0.35, held = 8) {
    this.pad.b[B[name]] = 1;
    await this.fast(held);
    this.pad.b[B[name]] = 0;
    await this.wait(after);
  }
  async hold(name, seconds, after = 0.3) {
    this.pad.b[B[name]] = 1;
    await this.wait(seconds);
    this.pad.b[B[name]] = 0;
    await this.wait(after);
  }
  async squeeze(name, seconds, power = 0.8) {
    for (let i = 1; i <= 10; i++) { this.pad.b[B[name]] = (power * i) / 10; await this.tick(); }
    await this.wait(seconds);
    for (let i = 9; i >= 0; i--) { this.pad.b[B[name]] = (power * i) / 10; await this.tick(); }
  }
  async lean(stick, [x, y], seconds) {
    const at = stick === "left" ? 0 : 2;
    const put = async (k) => { this.pad.a[at] = x * k; this.pad.a[at + 1] = y * k; await this.tick(); };
    for (const k of [0.4, 0.8, 1]) await put(k);
    await this.wait(seconds);
    for (const k of [0.6, 0.2, 0]) await put(k);
  }
  flick(way, after = 0.1) { return this.lean("left", way, 0.05).then(() => this.wait(after)); }
  shot() { return this.page.screenshot({ path: `${OUT}/${this.name}-${String(this.frames)}.jpg`, type: "jpeg", quality: 70 }); }
  async until(what, test, arg, max = 12) {
    for (let i = 0; i < max * 60; i++) { if (await this.page.evaluate(test, arg)) return true; await this.tick(); }
    this.note(`GAVE UP on ${what}`);
    await this.shot();
    return false;
  }
  seen(id, max) { return this.until(id, (i) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.getClientRects().length > 0), id, max); }
  gone(id, max) { return this.until(`no ${id}`, (i) => [...document.querySelectorAll(`[data-testid="${i}"]`)].every((e) => e.getClientRects().length === 0), id, max); }
  focus() { return this.page.evaluate(() => { const e = document.querySelector("[data-pad-focus]"); return e && { id: e.dataset.testid ?? "", text: (e.ariaLabel ?? e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60) }; }); }
  async bump(what, by = "rb", most = 14, after = 0.22) {
    for (let i = 0; i < most; i++) {
      const at = await this.focus();
      if (at && (at.id === what || (what instanceof RegExp && what.test(at.text)))) return true;
      await this.tap(by, after, 6);
    }
    this.note(`never reached ${String(what)}: ${JSON.stringify(await this.focus())}`);
    await this.shot();
    return false;
  }
  marker() {
    return this.page.evaluate(() => {
      const s = __filmer.scene(), m = s?.children.list.find((c) => c.name === "pad_marker");
      return m?.visible ? s.pitch.worldToGrid(m.x, m.y) : null;
    });
  }
  async goTo(square, pace = 0.1) {
    for (let i = 0; i < 24; i++) {
      const at = await this.marker();
      if (!at) { this.note("no marker"); return false; }
      const dx = Math.sign(square.x - at.x), dy = Math.sign(square.y - at.y);
      if (dx === 0 && dy === 0) return true;
      await this.flick(WAY[`${dx},${dy}`], pace);
    }
    this.note(`marker stuck at ${JSON.stringify(await this.marker())}`);
    await this.shot();
    return false;
  }
  async walk(target, most = 24) {
    for (let i = 0; i < most; i++) {
      const way = await this.page.evaluate((t) => {
        const all = [...(document.querySelector("[data-testid='pad-keyboard']") ?? document).querySelectorAll("button, a, input, select")].filter((e) => e.getClientRects().length);
        const to = all.find((e) => e.dataset.testid === t || (e.ariaLabel ?? e.textContent).trim() === t), at = document.querySelector("[data-pad-focus]");
        if (!to || !at) return "lost";
        if (to === at) return "there";
        const a = at.getBoundingClientRect(), b = to.getBoundingClientRect();
        const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
        if (Math.abs(dy) > a.height / 2) return dy > 0 ? "down" : "up";
        return dx > 0 ? "right" : "left";
      }, target);
      if (way === "there") return true;
      if (way === "lost") break;
      await this.lean("left", { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[way], 0.05);
      await this.wait(0.05);
    }
    this.note(`never walked to ${target}: ${JSON.stringify(await this.focus())}`);
    await this.shot();
    return false;
  }
  dice(d6, d8 = []) { return this.page.evaluate(([a, b]) => __filmer.dice(a, b), [d6, d8]); }
  async cut() {
    this.rolling = false;
    this.ffmpeg.stdin.end();
    await new Promise((r) => this.ffmpeg.on("close", r));
    const log = this.match ? await this.page.evaluate(() => __filmer.log.map((l) => l.join("  ")).join("\n")) : "";
    writeFileSync(`${OUT}/${this.name}.json`, JSON.stringify({ fps: 60 / EVERY, states: this.states }));
    writeFileSync(`${OUT}/${this.name}.txt`, `${String(this.frames)} frames\n${this.notes.join("\n")}\n----\n${log}`);
    const { peak, pcm } = await this.page.evaluate(([from, s]) => __clock.render(from, s), [this.audioFrom, this.n / 60]);
    writeFileSync(`${OUT}/${this.name}.pcm`, Buffer.from(pcm, "base64"));
    console.log(`FILM ${this.name}: ${String(this.frames)} frames, ${(this.n / 60).toFixed(1)} s, sound ${peak.toFixed(2)}`);
    for (const note of this.notes) console.log(`   ${note}`);
  }
}
