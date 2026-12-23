const FILES = "bb-files-v1";
const RECENT = "bb-recent-v1";
const KEPT = [FILES, RECENT];
const RECENT_BYTES = 400_000_000;
const PAGE = "/index.html";
const MANIFEST = "/offline-manifest.json";
const HASH_HEADER = "x-bb-hash";
const MODEL_FILE = /^\/sprites\/bloodbowl\/(?!sideline_)([^/]+)\/(.+)$/;
const HASHED_FILE = /^\/assets\/[^/]+\.(js|css)$/;
const FIRST_PAINT = /^\/(fonts|icons)\//;
const STILL_FILE = /\/(stand|portrait\/(base|hero))\.layer$/;
const CORE = "core";
const COPY_MARK = "/offline-copy";
const PARALLEL = 6;
const PROGRESS_STEP = 25;
const YIELD_MS = 250;

const state = { manifest: undefined, foreground: 0, trimming: undefined, arriving: new Map() };

self.addEventListener("install", (event) => {
  event.waitUntil(
    refresh({ models: [], everything: false }, () => undefined)
      .catch((error) => console.warn("[sw] offline files not stored", error))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(dropOldCaches().then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep") return;
  const models = Array.isArray(event.data.models)
    ? event.data.models.filter((model) => typeof model === "string")
    : [];
  event.waitUntil(keep(event.data, models, event.source));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/__/")) return;
  if (request.mode === "navigate") {
    state.manifest = deployedManifest();
    event.respondWith(freshPage(event));
  } else if (!request.headers.has("range")) event.respondWith(savedFirst(event, decodeURI(url.pathname)));
});

async function dropOldCaches() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith("bb-") && !KEPT.includes(name))
      .map((name) => caches.delete(name))
  );
}

function isHtml(response) {
  return (response.headers.get("content-type") ?? "").includes("text/html");
}

async function freshManifest() {
  const response = await fetch(MANIFEST, { cache: "no-cache" });
  if (!response.ok || isHtml(response)) throw new Error(`no ${MANIFEST}: ${response.status}`);
  const manifest = await response.clone().json();
  const keepManifest = async () => (await caches.open(FILES)).put(MANIFEST, response);
  return { manifest, online: true, keepManifest };
}

async function latestManifest() {
  try {
    return await freshManifest();
  } catch (error) {
    const saved = await caches.match(MANIFEST, { cacheName: FILES });
    if (saved) return { manifest: await saved.json(), online: false, keepManifest: async () => undefined };
    throw error;
  }
}

async function deployedManifest() {
  const { manifest } = await latestManifest().catch(() => ({ manifest: undefined }));
  return manifest;
}

function shellFiles(manifest) {
  return Object.entries(manifest.shell).filter(([path]) => path !== PAGE);
}

function modelFiles(manifest, model) {
  return Object.entries(manifest.models[model] ?? {}).map(([rest, hash]) => [
    `/sprites/bloodbowl/${model}/${rest}`,
    hash,
  ]);
}

function stillFiles(manifest) {
  return Object.keys(manifest.models).flatMap((model) => {
    const files = modelFiles(manifest, model);
    const smooth = files.some(([path]) => path.endsWith("/stand.layer"));
    return smooth ? files.filter(([path]) => STILL_FILE.test(path)) : files;
  });
}

function expectedHash(manifest, path) {
  const [, model, rest] = MODEL_FILE.exec(path) ?? [];
  return model === undefined ? (manifest.shell[path] ?? manifest.core[path]) : manifest.models[model]?.[rest];
}

function modelOf(path) {
  return MODEL_FILE.exec(path)?.[1];
}

async function sweep(manifest, failed) {
  await Promise.all(KEPT.map((name) => sweepCache(name, manifest, failed)));
}

async function sweepCache(name, manifest, failed) {
  const cache = await caches.open(name);
  for (const request of await cache.keys()) {
    const path = decodeURI(new URL(request.url).pathname);
    if (path === PAGE || path === MANIFEST || path === COPY_MARK || failed.has(modelOf(path))) continue;
    const saved = await cache.match(request);
    if (saved?.headers.get(HASH_HEADER) !== expectedHash(manifest, path))
      await cache.delete(request);
  }
}

async function switchDeploy(latest, failed, runningBuild) {
  const cache = await caches.open(FILES);
  if (failed.has("") || failed.has(CORE) || !(await storeFile(cache, PAGE, latest.manifest.shell[PAGE]))) return null;
  await latest.keepManifest();
  if (runningBuild && runningBuild === latest.manifest.build) await sweep(latest.manifest, failed);
  return latest.manifest.build;
}

async function keepsWholeCopy(asked) {
  const cache = await caches.open(FILES);
  if (asked) await cache.put(COPY_MARK, new Response("asked"));
  return (await cache.match(COPY_MARK)) !== undefined;
}

async function refresh({ models, everything: copyAsked }, report, runningBuild) {
  const everything = await keepsWholeCopy(copyAsked);
  const latest = await latestManifest();
  const { manifest, online } = latest;
  state.manifest = Promise.resolve(manifest);
  const core = everything ? [...Object.entries(manifest.core), ...stillFiles(manifest)] : [];
  const inCore = new Set(core.map(([path]) => path));
  const files = [
    ...shellFiles(manifest).map((file) => [...file, ""]),
    ...core.map((file) => [...file, CORE]),
    ...models.flatMap((model) => modelFiles(manifest, model).filter(([path]) => !inCore.has(path)).map((file) => [...file, model])),
  ];
  const failed = await storeFiles(files, report);
  const savedBuild = await switchDeploy(latest, failed, runningBuild);
  const asked = models.filter((model) => model in manifest.models);
  const wholeInCore = Object.keys(manifest.models).filter((model) => modelFiles(manifest, model).every(([path]) => inCore.has(path)));
  const withCore = everything && !failed.has(CORE) ? [CORE, ...wholeInCore] : [];
  return { ready: [...withCore, ...asked.filter((model) => !failed.has(model))], bytes: manifest.bytes ?? {}, online, savedBuild };
}

async function keep({ id, runningBuild, everything = false }, models, client) {
  const report = (done, total) => {
    if (done % PROGRESS_STEP === 0 || done === total)
      client?.postMessage({ type: "progress", id, done, total });
  };
  const kept = await refresh({ models, everything }, report, runningBuild).catch((error) => {
    console.warn("[sw] offline files not kept", error);
    return { ready: [], bytes: {}, online: false };
  });
  client?.postMessage({ type: "kept", id, ...kept });
}

async function pageIsQuiet() {
  while (state.foreground > 0) await new Promise((resolve) => setTimeout(resolve, YIELD_MS));
}

async function storeFiles(files, report) {
  const cache = await caches.open(FILES);
  const queue = [...files];
  const failed = new Set();
  let done = 0;
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [path, hash, group] = next;
      const stored = await storeFile(cache, path, hash).catch(() => false);
      if (!stored) failed.add(group);
      done += 1;
      report(done, files.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return failed;
}

async function storeFile(cache, path, hash) {
  const saved = await cache.match(path);
  if (saved?.headers.get(HASH_HEADER) === hash) return true;
  const recent = await caches.match(path, { cacheName: RECENT });
  if (recent?.headers.get(HASH_HEADER) === hash) {
    await cache.put(path, recent);
    await (await caches.open(RECENT)).delete(path);
    return true;
  }
  await pageIsQuiet();
  const response = await fetch(path, { cache: HASHED_FILE.test(path) ? "default" : "no-cache", priority: "low" });
  if (!response.ok || (isHtml(response) && !path.endsWith(".html"))) return false;
  await cache.put(path, await stamped(response, hash));
  return true;
}

async function stamped(response, hash) {
  const headers = new Headers(response.headers);
  headers.set(HASH_HEADER, hash);
  headers.delete("vary");
  return new Response(await response.blob(), { status: response.status, headers });
}

async function savedFirst(event, path) {
  if (HASHED_FILE.test(path) || FIRST_PAINT.test(path)) {
    return (await caches.match(path, { cacheName: FILES })) ?? fetch(event.request);
  }
  state.manifest ??= deployedManifest();
  const manifest = await state.manifest;
  const hash = manifest && expectedHash(manifest, path);
  if (!hash) return fetch(event.request);
  await state.arriving.get(path);
  return (await savedCopy(path, hash)) ?? fetchAndRemember(event, path, hash);
}

async function savedCopy(path, hash) {
  for (const cacheName of KEPT) {
    const saved = await caches.match(path, { cacheName });
    if (saved?.headers.get(HASH_HEADER) === hash) return saved;
  }
  return undefined;
}

async function fetchAndRemember(event, path, hash) {
  state.foreground += 1;
  const arrival = Promise.withResolvers?.();
  if (arrival) state.arriving.set(path, arrival.promise);
  const done = () => {
    state.foreground -= 1;
    state.arriving.delete(path);
    arrival?.resolve();
  };
  try {
    const response = await fetch(event.request);
    if (!response.ok || isHtml(response)) {
      done();
      return response;
    }
    event.waitUntil(remember(path, hash, response.clone()).then(done, done).then(trimWhenQuiet));
    return response;
  } catch (error) {
    done();
    const older = await caches.match(path, { cacheName: FILES });
    if (older) return older;
    throw error;
  }
}

async function remember(path, hash, response) {
  const file = await stamped(response, hash);
  const cache = await caches.open(RECENT);
  await cache.put(path, file);
}

function trimWhenQuiet() {
  state.trimming ??= pageIsQuiet()
    .then(trimRecent)
    .finally(() => {
      state.trimming = undefined;
    });
  return state.trimming;
}

async function trimRecent() {
  const cache = await caches.open(RECENT);
  const newestFirst = (await cache.keys()).reverse();
  let bytes = 0;
  for (const request of newestFirst) {
    const saved = await cache.match(request);
    bytes += Number(saved?.headers.get("content-length") ?? 0);
    if (bytes > RECENT_BYTES) await cache.delete(request);
  }
}

async function freshPage(event) {
  try {
    return await fetch(event.request);
  } catch (error) {
    const saved = await caches.match(PAGE, { cacheName: FILES });
    if (saved) return saved;
    throw error;
  }
}
