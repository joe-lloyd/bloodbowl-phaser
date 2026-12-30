import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const root = process.cwd();
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".ts": "text/javascript", ".wasm": "application/wasm", ".webp": "image/webp", ".json": "application/json" };
export async function open(run) {
  const { chromium } = createRequire(join(root, "package.json"))("@playwright/test");
  const server = createServer(async (request, response) => {
    let path = new URL(request.url, "http://x").pathname;
    if (path === "/") { response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>x</title>"); return; }
    let file = path.startsWith("/lab/") ? join(here, path.slice(5)) : path.startsWith("/src/") || path.startsWith("/node_modules/") ? join(root, path) : path.startsWith("/rust/") ? join(here, path) : join(root, "public", path);
    try {
      let body;
      try { body = await readFile(file); } catch { file += ".ts"; body = await readFile(file); }
      if (extname(file) === ".ts") body = stripTypeScriptTypes(body.toString(), { mode: "strip" }).replaceAll('from "zod"', 'from "/node_modules/zod/index.js"').replaceAll('from "fzstd"', 'from "/node_modules/fzstd/esm/index.mjs"');
      response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(0, "0.0.0.0", done));
  const base = `http://${process.env.LOOK_HOST ?? "127.0.0.1"}:${server.address().port}`;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on("console", (line) => console.log(line.text()));
  page.on("pageerror", (error) => console.log("error:", error.message));
  await page.goto(base);
  try { await run(page, browser); } finally { await browser.close(); server.close(); }
}
