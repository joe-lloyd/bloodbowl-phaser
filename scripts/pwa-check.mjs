import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { chromium } from "@playwright/test";

const DIST = process.argv[2] ?? "dist";
const PORT = Number(process.argv[3] ?? 5399);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ROOT = resolve(DIST);
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
};
const CHUNKS = (await readdir(join(DIST, "assets"), { recursive: true }))
  .filter((name) => name.endsWith(".js"))
  .map((name) => name.split(sep).join("/"));
const ENTRY = await entryOf();
const LAST_LETTER = { one: "1", three: "3" };
const REDRAWN = "/venues/street/base.webp";
const NEVER_SERVED = "/assets/never-served-Deploy03.js";
let deploy = "one";
const BUNDLES = { one: chunkName(ENTRY, "one"), two: ENTRY, three: chunkName(ENTRY, "three") };

function chunkName(name, at) {
  return at === "two" ? name : name.replace(/.\.js$/, `${LAST_LETTER[at]}.js`);
}

function withChunkNames(text) {
  return CHUNKS.reduce((done, name) => done.replaceAll(name, chunkName(name, deploy)), text);
}

async function entryOf() {
  const page = await readFile(join(DIST, "index.html"), "utf8");
  return /assets\/(index-[\w-]{8}\.js)/.exec(page)[1];
}

function deployedManifest(text) {
  const manifest = JSON.parse(text);
  if (deploy !== "two") manifest.build = deploy;
  manifest.shell["/index.html"] = `${manifest.shell["/index.html"]}-${deploy}`;
  if (deploy === "three") {
    manifest.core[NEVER_SERVED] = "never";
    manifest.core[REDRAWN] = "redrawn";
  }
  return JSON.stringify(manifest);
}

async function deployedFile(file) {
  if (file === "index.html" || file === "offline-manifest.json") {
    const page = withChunkNames(await readFile(join(DIST, file), "utf8"));
    if (file !== "index.html") return deployedManifest(page);
    return deploy === "two" ? page : page.replace(/data-build="[^"]+"/, `data-build="${deploy}"`);
  }
  if (file.startsWith("assets/") && file.endsWith(".js")) {
    const name = CHUNKS.find((chunk) => `assets/${chunkName(chunk, deploy)}` === file);
    if (!name) throw new Error("not in this deploy");
    const code = withChunkNames(await readFile(join(DIST, "assets", name), "utf8"));
    return name === ENTRY ? `document.documentElement.dataset.bundle="${deploy}";${code}` : code;
  }
  const full = resolve(ROOT, file);
  if (!full.startsWith(ROOT + sep)) throw new Error(`${file} is outside ${DIST}`);
  return readFile(full);
}

const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, ORIGIN).pathname);
  const send = async (file) => {
    const body = await deployedFile(file);
    response.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    response.end(body);
  };
  try {
    await send(path === "/" ? "index.html" : path.slice(1));
  } catch {
    await send("index.html");
  }
}).listen(PORT, "127.0.0.1");

const failures = [];
const check = (name, passed, detail = "") => {
  console.log(`${passed ? "ok  " : "FAIL"} ${name} ${detail}`);
  if (!passed) failures.push(name);
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const settings = page.getByRole("button", { name: "Settings", exact: true });
const status = page.locator("#menu-mixer [role=status]");
async function checkStatus(name, text, timeout = 30_000) {
  const found = await status.filter({ hasText: text }).waitFor({ timeout })
    .then(() => true, () => false);
  check(name, found, await status.textContent());
}
const mounted = () =>
  page
    .getByRole("navigation", { name: "Main menu" })
    .waitFor({ timeout: 20_000 })
    .then(() => true, () => false);
const running = () => page.locator("html").getAttribute("data-bundle");
const checkRuns = async (name, bundle) => {
  const up = await mounted();
  const now = await running();
  check(name, up && now === bundle, `mounted ${up}, bundle ${now}`);
};
const checkControlled = async (name) => {
  const controlled = await page
    .waitForFunction(() => navigator.serviceWorker.controller?.state === "activated", null, {
      timeout: 20_000,
    })
    .then(() => true, () => false);
  check(name, controlled);
};
const cached = () =>
  page.evaluate(async () => {
    const out = {};
    for (const name of await caches.keys())
      out[name] = (await (await caches.open(name)).keys()).map((r) => r.url);
    return out;
  });

await page.goto(ORIGIN);
await checkControlled("the worker takes control");

const cdp = await context.newCDPSession(page);
const { errors, data } = await cdp.send("Page.getAppManifest");
const manifest = JSON.parse(data);
check("manifest has no errors", errors.length === 0, JSON.stringify(errors));
check("manifest display", manifest.display === "standalone");
const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
check("no installability errors", installabilityErrors.length === 0, JSON.stringify(installabilityErrors));

await page.reload();
await checkRuns("the first deploy runs", "one");
await settings.click();
await checkStatus("the running build is saved", "Game is up to date");
const { core } = JSON.parse(await deployedFile("offline-manifest.json"));
const initialFiles = new Set(Object.values(await cached()).flat());
const lab = Object.keys(core).find((path) => path.startsWith("/assets/lab/") && path.endsWith(".js"));
check("the sandbox is on demand before saving for offline play", lab && !initialFiles.has(ORIGIN + lab));
const savedCore = [...initialFiles].filter((url) => new URL(url).pathname in core).length;
check("a visit in a browser tab saves only the files it used", savedCore < Object.keys(core).length / 10, `${savedCore} of ${Object.keys(core).length}`);
await page.getByRole("button", { name: /Save for offline play \(\d+ MB\)/ }).click();
await checkStatus("the whole game is saved when asked", "up to date and saved offline", 120_000);
deploy = "two";
await page.getByRole("button", { name: "Check for updates" }).click();
await checkStatus("Settings finds a new deploy", "Update saved");
check("an update waits for the player", (await running()) === "one");
check("the running build stays cached until reload",
  Object.values(await cached()).flat().includes(`${ORIGIN}/assets/${BUNDLES.one}`));
await page.getByRole("button", { name: "Reload game" }).click();
await page.waitForSelector('html[data-bundle="two"]');
await checkRuns("a new deploy's bundle runs on the next load", "two");
await page.goto(`${ORIGIN}/leagues`);
check("a deep link runs the new bundle", (await running()) === "two");
await page.waitForTimeout(800);

const offlineManifest = JSON.parse(await deployedFile("offline-manifest.json"));
const stills = Object.entries(offlineManifest.models)
  .flatMap(([model, files]) => Object.keys(files).filter((file) => file.endsWith("/stand.layer")).map((file) => `/sprites/bloodbowl/${model}/${file}`));
const coreUrls = [...Object.keys({ ...offlineManifest.shell, ...offlineManifest.core }), ...stills].map((path) => new URL(path, ORIGIN).href);
const cachedUrls = async () => new Set(Object.values(await cached()).flat());
const missingCore = async () => {
  const stored = await cachedUrls();
  return coreUrls.filter((url) => !stored.has(url));
};
let missing = await missingCore();
for (let tries = 0; missing.length > 0 && tries < 120; tries += 1) {
  await page.waitForTimeout(500);
  missing = await missingCore();
}
await status.filter({ hasText: "saved offline" }).waitFor({ state: "attached", timeout: 60_000 });
const before = await cachedUrls();
check("every core file of the new deploy is cached", missing.length === 0, JSON.stringify(missing.slice(0, 5)));
check("the full offline copy includes the sandbox", Object.keys(offlineManifest.core)
  .some((path) => path.startsWith("/assets/lab/") && before.has(ORIGIN + path)));
check("the new bundle is cached", before.has(`${ORIGIN}/assets/${BUNDLES.two}`));
check("the old bundle is swept", !before.has(`${ORIGIN}/assets/${BUNDLES.one}`));
const animations = Object.entries(offlineManifest.models)
  .filter(([, files]) => Object.keys(files).some((file) => file.endsWith("/stand.layer")))
  .flatMap(([model, files]) => Object.keys(files).filter((file) => /^layered\/[^/]+\/base\.layer$/.test(file)).map((file) => `${ORIGIN}/sprites/bloodbowl/${model}/${file}`));
check(
  "no player's animations are cached before a team asks for them",
  animations.length > 0 && !animations.some((url) => before.has(url)),
  `${animations.length} animated bodies`
);

await page.evaluate(() => fetch("/assets/gone-AAAAAAAA.js"));
await page.waitForTimeout(300);
const after = await cached();
check("a missing chunk answered with HTML is not cached", !JSON.stringify(after).includes("gone-"));

await page.evaluate(async () => {
  const old = await caches.open("bb-assets-v0");
  await old.put("/old", new Response("old"));
  const registration = await navigator.serviceWorker.getRegistration();
  await registration.unregister();
});
await page.goto(ORIGIN);
await checkControlled("a fresh worker takes control");
check("an old cache is removed on activate", !("bb-assets-v0" in (await cached())));

const savedPage = () =>
  page.evaluate(async () => (await caches.match("/index.html"))?.text() ?? "");
deploy = "three";
await page.reload();
await checkRuns("a deploy with a file that never downloads runs online", "three");
await settings.click();
await checkStatus("a partial download is not reported as saved", "Couldn’t verify");
let stored = await cachedUrls();
for (let tries = 0; !stored.has(`${ORIGIN}/assets/${BUNDLES.three}`) && tries < 120; tries += 1) {
  await page.waitForTimeout(500);
  stored = await cachedUrls();
}
await page.waitForTimeout(1500);
check("the half-saved deploy does not replace the saved page", (await savedPage()).includes(BUNDLES.two));
check("the last full deploy is not swept", (await cachedUrls()).has(`${ORIGIN}/assets/${BUNDLES.two}`));

server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await page.reload();
await checkRuns("the last full deploy starts offline", "two");
await settings.click();
await checkStatus("the offline copy is not reported as current", /Connect to check|Couldn’t verify/);
const offlineFiles = await page.evaluate(async (redrawn) => {
  const art = await fetch(redrawn).then((response) => response.ok, () => false);
  const faces = await document.fonts.load("700 16px 'Barlow Condensed'").catch(() => []);
  return { art, font: faces.length > 0 && faces.every((face) => face.status === "loaded") };
}, REDRAWN);
check("a venue saved by the half-arrived deploy still loads offline", offlineFiles.art);
check("the UI font loads offline", offlineFiles.font);

await page.addInitScript(() => {
  document.addEventListener("animationstart", (event) => {
    if (event.animationName === "cw-step-in" && event.target.closest(".cw-stage"))
      document.body.dataset.arrival = event.animationName;
  });
});
await page.goto(`${ORIGIN}/career`);
await page.getByRole("button", { name: /Begin Act/ }).click();
await page.locator('body[data-arrival="cw-step-in"]').waitFor();
check("the opening cast animates offline", await page.locator(".cw-dialog").isVisible());
await settings.click();
await page.emulateMedia({ reducedMotion: "reduce" });
await page.getByText("Career animations are off", { exact: false }).waitFor();
check("Career explains the device preference", (await page.locator("#cw-mixer").innerText()).includes("reduced motion"));

await context.close();
await browser.close();
process.exit(failures.length ? 1 : 0);
