import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { buffer } from "node:stream/consumers";
import {
  parseClaims,
  parseGameId,
  parseHost,
  parseRegistration,
  type ShardManifest,
} from "../../../src/boundary/labQueue";
import { firstPairs, played, readManifest, sharedDifference } from "./merge";

class Refusal extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface Queue {
  dir: string;
  reference: ShardManifest | null;
  claims: Map<string, string>;
}

const MANIFEST = "manifest.json";
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const RESULT = /^(?<id>[A-Za-z0-9-]+)\.(?<kind>json|json\.gz)$/;

function named(value: string, what: string): string {
  if (!NAME.test(value)) throw new Refusal(400, `Invalid ${what}: ${value}`);
  return value;
}

function atomic(file: string, bytes: string | Uint8Array) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file + ".tmp", bytes);
  renameSync(file + ".tmp", file);
}

const hostDir = (queue: Queue, host: string) =>
  path.join(queue.dir, "hosts", host);

function readClaims(dir: string): Map<string, string> {
  const file = path.join(dir, "claims.json");
  if (!existsSync(file)) return new Map();
  const claims = parseClaims(readFileSync(file, "utf8"));
  return new Map(Object.entries(claims));
}

function openQueue(dir: string): Queue {
  return {
    dir,
    reference: existsSync(path.join(dir, MANIFEST)) ? readManifest(dir) : null,
    claims: readClaims(dir),
  };
}

function reference(queue: Queue): ShardManifest {
  if (!queue.reference) throw new Refusal(409, "No host has registered yet");
  return queue.reference;
}

function pairJobs(queue: Queue, pair: string): string[] {
  return reference(queue)
    .jobs.filter((job) => job.pair === pair)
    .map((job) => job.id);
}

const finished = (queue: Queue, host: string, pair: string) =>
  pairJobs(queue, pair).every((id) => played(hostDir(queue, host), id));

const unfinished = (queue: Queue, host: string) =>
  [...queue.claims]
    .filter(([pair, owner]) => owner === host && !finished(queue, host, pair))
    .map(([pair]) => pair);

function saveClaims(queue: Queue) {
  atomic(
    path.join(queue.dir, "claims.json"),
    JSON.stringify(Object.fromEntries(queue.claims), null, 2)
  );
}

function register(queue: Queue, text: string) {
  const { host, manifest } = parseRegistration(text);
  named(host, "host");
  if (queue.reference) {
    const key = sharedDifference(queue.reference, manifest);
    if (key) throw new Refusal(409, `${host} differs from the queue on ${key}`);
  } else {
    atomic(path.join(queue.dir, MANIFEST), JSON.stringify(manifest));
    queue.reference = manifest;
  }
  atomic(path.join(hostDir(queue, host), MANIFEST), JSON.stringify(manifest));
  const owed = unfinished(queue, host).flatMap((pair) =>
    pairJobs(queue, pair).filter((id) => !played(hostDir(queue, host), id))
  );
  return { owed };
}

function registered(queue: Queue, text: string): string {
  const host = named(parseHost(text), "host");
  if (!existsSync(path.join(hostDir(queue, host), MANIFEST)))
    throw new Refusal(409, `${host} has not registered`);
  return host;
}

function claim(queue: Queue, text: string, limit: number) {
  const host = registered(queue, text);
  const pair = firstPairs(reference(queue), limit).find(
    (candidate) => !queue.claims.has(candidate)
  );
  if (pair !== undefined) {
    queue.claims.set(pair, host);
    saveClaims(queue);
  }
  return { pair: pair ?? null };
}

function release(queue: Queue, text: string) {
  const host = registered(queue, text);
  const released = unfinished(queue, host);
  for (const pair of released) {
    queue.claims.delete(pair);
    for (const id of pairJobs(queue, pair))
      for (const file of [`games/${id}.json`, `traces/${id}.json.gz`])
        rmSync(path.join(hostDir(queue, host), file), { force: true });
  }
  saveClaims(queue);
  return { released };
}

function status(queue: Queue, limit: number) {
  const pairs = queue.reference ? firstPairs(queue.reference, limit) : [];
  const hosts: Record<string, { claimed: number; finished: number }> = {};
  for (const [pair, host] of queue.claims) {
    const row = hosts[host] ?? { claimed: 0, finished: 0 };
    row.claimed++;
    if (finished(queue, host, pair)) row.finished++;
    hosts[host] = row;
  }
  return {
    pairs: pairs.length,
    free: pairs.filter((pair) => !queue.claims.has(pair)).length,
    hosts,
  };
}

interface Upload {
  host: string;
  folder: string;
  file: string;
}

function uploadTarget(queue: Queue, upload: Upload) {
  const match = RESULT.exec(upload.file)?.groups;
  const kind = upload.folder === "games" ? "json" : "json.gz";
  if (match?.["kind"] !== kind) throw new Refusal(400, "Unknown result file");
  const id = match["id"] ?? "";
  const job = reference(queue).jobs.find((candidate) => candidate.id === id);
  if (!job) throw new Refusal(404, `${id} is not in the queue's job list`);
  if (queue.claims.get(job.pair) !== upload.host)
    throw new Refusal(409, `${job.pair} is not claimed by ${upload.host}`);
  const file = path.join(
    hostDir(queue, upload.host),
    upload.folder,
    upload.file
  );
  return { id, kind, file };
}

function store(queue: Queue, upload: Upload, bytes: Buffer) {
  const { id, kind, file } = uploadTarget(queue, upload);
  if (kind === "json" && parseGameId(bytes.toString("utf8")) !== id)
    throw new Refusal(400, `${upload.file} holds another game`);
  if (existsSync(file)) {
    if (readFileSync(file).equals(bytes)) return { stored: false };
    throw new Refusal(409, `${id} is already stored with other content`);
  }
  atomic(file, bytes);
  return { stored: true };
}

interface Call {
  queue: Queue;
  method: string;
  parts: string[];
  body: Buffer;
}

function post(call: Call, action: string, limit: number) {
  const text = call.body.toString("utf8");
  switch (action) {
    case "register":
      return register(call.queue, text);
    case "claim":
      return claim(call.queue, text, limit);
    case "release":
      return release(call.queue, text);
    default:
      throw new Refusal(404, `No action ${action}`);
  }
}

function route(call: Call, limit: number): unknown {
  const [action = "", folder = "", file = ""] = call.parts;
  if (call.method === "POST") return post(call, action, limit);
  if (call.method === "GET" && action === "status")
    return status(call.queue, limit);
  if (call.method === "PUT" && (folder === "games" || folder === "traces"))
    return store(
      call.queue,
      { host: named(action, "host"), folder, file },
      call.body
    );
  throw new Refusal(404, `No route for ${call.method} ${call.parts.join("/")}`);
}

export function queueHandler(options: { root: string; pairs: number }) {
  const queues = new Map<string, Queue>();
  const queueFor = (name: string) => {
    const dir = path.join(options.root, named(name, "queue"));
    const queue = queues.get(dir) ?? openQueue(dir);
    queues.set(dir, queue);
    return queue;
  };
  return async (request: IncomingMessage, response: ServerResponse) => {
    const [name = "", ...parts] = new URL(
      request.url ?? "/",
      "http://queue"
    ).pathname
      .split("/")
      .filter(Boolean)
      .map((part) => decodeURIComponent(part));
    try {
      const call = {
        queue: queueFor(name),
        method: request.method ?? "",
        parts,
        body: await buffer(request),
      };
      const value = route(call, options.pairs);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    } catch (error) {
      const code = error instanceof Refusal ? error.status : 500;
      response.writeHead(code, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
        })
      );
    }
  };
}
