import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { createReadStream, existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createSecureServer, type Http2ServerRequest, type Http2ServerResponse } from "node:http2";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompressSync, constants } from "node:zlib";

const pause = promisify(setTimeout);
const TICK_MS = 5;
const TEXT_QUALITY = 5;
const CHUNK = 16_384;
const MIME: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=UTF-8",
  ".js": "application/javascript; charset=UTF-8",
  ".css": "text/css; charset=UTF-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
};
const COMPRESSED = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg"]);

export interface Shape {
  readonly megabits: number;
  readonly latencyMs: number;
}

interface Traffic {
  requests: number;
  bytes: number;
}

type Headers = Readonly<Record<string, string>>;

interface HeaderRule {
  readonly pattern: RegExp;
  readonly headers: Headers;
}

interface Identity {
  readonly key: Buffer;
  readonly cert: Buffer;
  readonly trustFlag: string;
}

export interface Hosting {
  readonly root: string;
  readonly netlifyToml: string;
  readonly identity: Identity;
}

export interface ShapedServer {
  readonly url: string;
  readonly traffic: Readonly<Traffic>;
  close(): void;
}

interface Answer {
  readonly status: 200 | 304;
  readonly headers: Headers;
  readonly bytes: number;
  readonly body: Iterable<Buffer> | AsyncIterable<Buffer>;
}

function headerRules(netlifyToml: string): HeaderRule[] {
  return netlifyToml
    .split("[[headers]]")
    .slice(1)
    .map((block) => {
      const [, target = ""] = /for = "([^"]+)"/.exec(block) ?? [];
      const pairs = [...block.matchAll(/^\s+([\w-]+) = "([^"]*)"$/gm)]
        .map(([, name = "", value = ""]) => [name.toLowerCase(), value] as const)
        .filter(([name]) => name !== "for");
      const source = target.replaceAll(".", String.raw`\.`).replaceAll("*", ".*");
      return { pattern: new RegExp(`^${source}$`), headers: Object.fromEntries(pairs) };
    });
}

function sharedLine({ megabits }: Shape) {
  const bytesPerMs = (megabits * 1_000_000) / 8 / 1000;
  const waiting: { need: number; done: () => void }[] = [];
  const line = { credit: 0, last: performance.now() };
  const timer = setInterval(() => {
    const now = performance.now();
    line.credit = Math.min(line.credit + bytesPerMs * (now - line.last), bytesPerMs * TICK_MS * 8);
    line.last = now;
    for (let next = waiting[0]; next && line.credit > 0; next = waiting[0]) {
      line.credit -= next.need;
      waiting.shift();
      next.done();
    }
  }, TICK_MS);
  return {
    take: (need: number) =>
      new Promise<void>((done) => {
        waiting.push({ need, done });
      }),
    stop: () => {
      clearInterval(timer);
    },
  };
}

function* slices(body: Buffer): Iterable<Buffer> {
  for (let at = 0; at < body.length; at += CHUNK) yield body.subarray(at, at + CHUNK);
}

export function selfSigned(): Identity {
  const folder = mkdtempSync(path.join(tmpdir(), "bb-load-"));
  const key = path.join(folder, "key.pem");
  const certFile = path.join(folder, "cert.pem");
  const request = ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=127.0.0.1"];
  execFileSync("openssl", [...request, "-keyout", key, "-out", certFile], { stdio: "ignore" });
  const cert = readFileSync(certFile);
  const publicKey = new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" });
  const trusted = createHash("sha256").update(publicKey).digest("base64");
  return { key: readFileSync(key), cert, trustFlag: `--ignore-certificate-errors-spki-list=${trusted}` };
}

function siteFiles({ root, netlifyToml }: Hosting) {
  const rules = headerRules(netlifyToml);
  const compressed = new Map<string, Buffer>();
  const compressedBody = (file: string) => {
    const body = compressed.get(file)
      ?? brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: TEXT_QUALITY } });
    compressed.set(file, body);
    return body;
  };
  const headersFor = (pathname: string, file: string): Headers => {
    const { size, mtimeMs } = statSync(file);
    const matching = rules.filter(({ pattern }) => pattern.test(pathname));
    return {
      "cache-control": "public,max-age=0,must-revalidate",
      ...Object.fromEntries(matching.flatMap(({ headers }) => Object.entries(headers))),
      etag: `"${createHash("sha1").update(`${file}${String(size)}${String(mtimeMs)}`).digest("hex")}"`,
      "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
    };
  };
  return (pathname: string, known: string | undefined): Answer => {
    const wanted = path.join(root, path.normalize(pathname));
    const file = existsSync(wanted) && statSync(wanted).isFile() ? wanted : path.join(root, "index.html");
    const headers = headersFor(pathname, file);
    if (known === headers["etag"]) return { status: 304, headers, bytes: 0, body: [] };
    if (!COMPRESSED.has(path.extname(file)))
      return { status: 200, headers, bytes: statSync(file).size, body: createReadStream(file, { highWaterMark: CHUNK }) };
    const body = compressedBody(file);
    return { status: 200, headers: { ...headers, "content-encoding": "br" }, bytes: body.length, body: slices(body) };
  };
}

interface Meter {
  take(need: number): Promise<void>;
  count(sent: number): void;
}

async function send(response: Http2ServerResponse, answer: Answer, meter: Meter): Promise<void> {
  response.writeHead(answer.status, { ...answer.headers, ...(answer.status === 200 && { "content-length": answer.bytes }) });
  for await (const chunk of answer.body) {
    await meter.take(chunk.length);
    if (response.stream.destroyed) return;
    meter.count(chunk.length);
    if (!response.write(chunk)) await new Promise((resolve) => response.stream.once("drain", resolve).once("close", resolve));
  }
  response.end();
}

export async function shapedServer(hosting: Hosting, shape: Shape): Promise<ShapedServer> {
  const answerFor = siteFiles(hosting);
  const line = sharedLine(shape);
  const traffic: Traffic = { requests: 0, bytes: 0 };
  const { key, cert } = hosting.identity;
  const serve = async (request: Http2ServerRequest, response: Http2ServerResponse) => {
    const { pathname } = new URL(request.url, "https://localhost");
    const answer = answerFor(decodeURIComponent(pathname), request.headers["if-none-match"]);
    await pause(shape.latencyMs);
    traffic.requests += 1;
    await send(response, answer, {
      take: line.take,
      count: (bytes) => {
        traffic.bytes += bytes;
      },
    });
  };
  const server = createSecureServer({ key, cert, allowHTTP1: false }, (request, response) => {
    serve(request, response).catch(() => {
      response.stream.destroy();
    });
  });
  const sessions = new Set<{ destroy(): void }>();
  server.on("session", (session) => {
    sessions.add(session);
    session.once("close", () => sessions.delete(session));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (typeof address !== "object" || !address) throw new Error("The load server has no port");
  return {
    url: `https://127.0.0.1:${String(address.port)}`,
    traffic,
    close: () => {
      line.stop();
      for (const session of sessions) session.destroy();
      server.close();
    },
  };
}
