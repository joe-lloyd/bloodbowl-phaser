import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const { values } = parseArgs({
  options: {
    desk: { type: "string" },
    songs: { type: "string", default: "music/strudel" },
    out: { type: "string", default: "music/bounces" },
    song: { type: "string" },
    stems: { type: "string", default: "menu,drive,final" },
    preroll: { type: "string", default: "8" },
    jobs: { type: "string", default: "3" },
  },
});
if (!values.desk || !values.song) {
  console.error("usage: node bounce.mjs --desk <strudel-desk checkout> --song a,b [--stems menu,drive,final] [--songs dir] [--out dir]");
  process.exit(2);
}

const desk = resolve(values.desk);
const songs = resolve(values.songs);
const out = resolve(values.out);
mkdirSync(out, { recursive: true });
execFileSync(process.execPath, ["scripts/overtime/bundle.mjs"], { cwd: desk, stdio: "inherit" });
execFileSync(process.execPath, ["scripts/bounce/build.mjs", "dist/bounce"], { cwd: desk, stdio: "inherit" });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".flac": "audio/flac", ".wav": "audio/wav" };
const ROOTS = [
  ["/songs/overtime/", join(desk, "dist/packs/overtime")],
  ["/songs/", songs],
  ["/", join(desk, "dist/bounce")],
];

function fileFor(url) {
  const path = decodeURIComponent(new URL(url, "http://local").pathname);
  for (const [prefix, dir] of ROOTS) {
    if (!path.startsWith(prefix)) continue;
    const file = normalize(join(dir, path.slice(prefix.length) || "index.html"));
    if (file.startsWith(dir) && existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

const server = createServer((req, res) => {
  const file = fileFor(req.url ?? "/");
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "content-length": statSync(file).size, "cache-control": "max-age=3600" });
  createReadStream(file).pipe(res);
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const context = await browser.newContext({ acceptDownloads: true });
let failed = 0;
const queue = values.song.split(",").flatMap((song) => values.stems.split(",").map((stem) => ({ song, stem })));

async function bounceOne({ song, stem }) {
  const page = await context.newPage();
  page.on("pageerror", (error) => console.error(`${song} ${stem}: ${error.message}`));
  await page.goto(base);
  await page.waitForFunction(() => "bounce" in window);
  const started = Date.now();
  try {
    const request = { song, stem, preroll: Number(values.preroll), rate: 44100 };
    const [download, info] = await Promise.all([
      page.waitForEvent("download", { timeout: 0 }),
      page.evaluate((r) => window.bounce(r), request),
    ]);
    await download.saveAs(join(out, info.name));
    const took = ((Date.now() - started) / 1000).toFixed(0);
    console.log(`${info.name} ${info.seconds.toFixed(2)}s peak=${info.peak.toFixed(3)} rms=${info.rms.toFixed(4)} schedule=${(info.scheduleMs / 1000).toFixed(0)}s render=${(info.renderMs / 1000).toFixed(0)}s took=${took}s`);
  } catch (error) {
    failed++;
    console.error(`${song} ${stem} failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  await page.close();
}

async function warm() {
  const files = readdirSync(join(desk, "dist/packs/overtime")).map((name) => `songs/overtime/${name}`);
  const page = await context.newPage();
  await page.goto(base);
  const sizes = await page.evaluate(async (urls) => {
    const got = [];
    for (const url of urls) got.push((await (await fetch(url)).arrayBuffer()).byteLength);
    return got;
  }, files);
  console.log(`warmed ${files.length} pack files, ${(sizes.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB`);
  await page.close();
}

async function worker(index) {
  await new Promise((done) => setTimeout(done, index * 15000));
  for (let job = queue.shift(); job; job = queue.shift()) await bounceOne(job);
}

await warm();
await Promise.all(Array.from({ length: Number(values.jobs) }, (_, i) => worker(i)));
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
