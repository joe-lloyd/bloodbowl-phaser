import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ORDER = ["menus", "typing", "setup", "pitch", "blitz", "pass", "sidelines", "end"];
const TAKES = process.env.TAKES ?? "takes";
const OUT = "film-final";
const FADE = 0.25;
mkdirSync(`${OUT}/parts`, { recursive: true });

const words = JSON.parse(readFileSync("e2e/film/captions.json", "utf8"));
const fonts = readFileSync("src/ui/styles/fonts.css", "utf8").replaceAll('url("/fonts/', `url("file://${path.resolve("public/fonts")}/`);
writeFileSync("e2e/film/fonts.css", fonts);
for (const name of ["dock", "card"]) {
  const html = readFileSync(`e2e/film/${name}.html`, "utf8").replace("FONTS", "fonts.css").replace("PADJS", "pad.js");
  writeFileSync(`e2e/film/${name}.built.html`, html);
}
const url = (name) => `file://${path.resolve(`e2e/film/${name}.built.html`)}`;
const browser = await chromium.launch();
const run = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });

const card = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await card.goto(url("card"));
await card.evaluate(() => document.fonts.ready);
await card.waitForTimeout(400);
await card.screenshot({ path: `${OUT}/card.png` });

const dock = await browser.newPage({ viewport: { width: 1920, height: 270 } });
await dock.goto(url("dock"));
await dock.evaluate(() => document.fonts.ready);
const rest = { b: Array(17).fill(0), a: [0, 0, 0, 0] };
await dock.evaluate((s) => window.show(s, "[RB] and [LB] step through the actions", "[A] chooses one. [Y] looks around, [B] goes back, hold [X] to end.", 1), { b: [1, 0, 0, 0, 0, 1, 0, 0.6, ...Array(9).fill(0)], a: [0.8, -0.6, 0, 0] });
await dock.waitForTimeout(400);
await dock.screenshot({ path: `${OUT}/dock-test.png` });

const parts = [];
const chapters = [];
let at = 0;
for (const name of ORDER) {
  const dir = existsSync(`${TAKES}/film-${name}/film-out`) ? `${TAKES}/film-${name}/film-out` : `${TAKES}/film-${name}`;
  if (!existsSync(`${dir}/${name}.json`)) { console.log(`no take ${name}`); continue; }
  const { fps, states } = JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8"));
  const seconds = states.length / fps;
  const encoder = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", `${OUT}/parts/${name}-dock.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  let last = "", image = null, said = "", since = 0;
  for (const [i, state] of states.entries()) {
    const key = state.c[0];
    if (key !== said) { said = key; since = i; }
    const [title, text] = words[key] ?? state.c;
    const alpha = since === 0 ? 1 : Math.min(1, (i - since + 1) / (fps * 0.2));
    const view = JSON.stringify([state.b, state.a, title, text, alpha.toFixed(2)]);
    if (view !== last) {
      last = view;
      await dock.evaluate(([s, a, b, c]) => window.show(s, a, b, c), [state, title, text, alpha]);
      image = await dock.screenshot({ type: "jpeg", quality: 96 });
    }
    if (!encoder.stdin.write(image)) await new Promise((r) => encoder.stdin.once("drain", r));
  }
  encoder.stdin.end();
  await new Promise((r) => encoder.on("close", r));
  const end = Math.max(0, seconds - FADE).toFixed(3);
  run(["-i", `${dir}/${name}.mp4`, "-i", `${OUT}/parts/${name}-dock.mp4`, "-f", "s16le", "-ar", "48000", "-ac", "2", "-i", `${dir}/${name}.pcm`,
    "-filter_complex", `[0:v]scale=1920:810[g];[g][1:v]vstack,fps=${String(Math.max(fps, 30))},fade=t=in:d=${FADE}:color=0x07131c,fade=t=out:st=${end}:d=${FADE}:color=0x07131c,format=yuv420p[v];[2:a]volume=2.2,afade=t=in:d=0.1,afade=t=out:st=${end}:d=${FADE},apad[a]`,
    "-map", "[v]", "-map", "[a]", "-t", seconds.toFixed(3), "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", `${OUT}/parts/${name}.mp4`]);
  parts.push(`${name}.mp4`);
  chapters.push({ name, at: +at.toFixed(2), seconds: +seconds.toFixed(2) });
  at += seconds;
  run(["-i", `${OUT}/parts/${name}.mp4`, "-vf", `fps=${(16 / seconds).toFixed(4)},scale=640:-1,tile=4x4`, "-frames:v", "1", "-q:v", "4", `${OUT}/sheet-${name}.jpg`]);
}
const rate = Number(process.env.RATE ?? 30);
run(["-loop", "1", "-framerate", String(rate), "-t", "9", "-i", `${OUT}/card.png`, "-f", "lavfi", "-t", "9", "-i", "anullsrc=r=48000:cl=stereo", "-vf", `fade=t=in:d=0.4:color=0x07131c,fade=t=out:st=8.5:d=0.5:color=0x07131c,format=yuv420p`, "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", `${OUT}/parts/card.mp4`]);
parts.push("card.mp4");
chapters.push({ name: "card", at: +at.toFixed(2), seconds: 9 });
writeFileSync(`${OUT}/parts/list.txt`, parts.map((p) => `file '${p}'`).join("\n"));
run(["-f", "concat", "-safe", "0", "-i", `${OUT}/parts/list.txt`, "-r", String(rate), "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", `${OUT}/controller.mp4`]);
writeFileSync(`${OUT}/chapters.json`, JSON.stringify(chapters, null, 1));
console.log(JSON.stringify(chapters));
await browser.close();
void rest;
