import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import path from "node:path";
import { text } from "node:stream/consumers";
import { trainingEnvironment } from "../boundary/environment";
import { candidateStore } from "./candidates";
import { coverageReader } from "./coverage";
import { trainingHandler } from "./handler";
import { localProcesses } from "./processes";
import { runStore } from "./runs";
import { labsElsewhere } from "./dailyDriver";
import { toolHandlers } from "./tools";
import { trainingStore } from "./training";
import { xrayStore } from "./xray";

const MAX_BODY = 1_000_000;
const env = trainingEnvironment();
const REPOSITORY = path.resolve(import.meta.dirname, "../..");
if (
  !path
    .relative(REPOSITORY, path.resolve(env.TRAINING_GROUND_DATA))
    .startsWith("..")
)
  throw new Error("Keep TRAINING_GROUND_DATA outside the repository");
const TICK_MS = 20_000;
const now = () => new Date();
const data = env.TRAINING_GROUND_DATA;
const runsDir = path.join(data, "runs");
const candidates = candidateStore({ dir: data, now });
const runs = runStore({
  dir: runsDir,
  data,
  fleet: env.fleet,
  candidates,
  processes: localProcesses(REPOSITORY, env.jobEnvironment),
  now,
});
const training = trainingStore({
  dir: path.join(data, "training"),
  fleet: env.fleet,
  candidates,
  processes: localProcesses(REPOSITORY, env.jobEnvironment),
  busy: labsElsewhere(runs),
  now,
});
const tick = () => {
  void training.tick();
};
setInterval(tick, TICK_MS);
tick();
const coverage = coverageReader({
  fleetRuns: path.join(path.dirname(env.fleet), "runs"),
  runs: runsDir,
  head: execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: REPOSITORY,
    encoding: "utf8",
  }).trim(),
});
const xray = xrayStore(path.join(data, "xray.json"));
const handle = trainingHandler({
  handlers: toolHandlers({ candidates, runs, training, coverage, xray }),
  root: path.join(REPOSITORY, "dist-training"),
  hosts: env.TRAINING_GROUND_NAMES,
});

function headersOf(message: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers))
    if (value !== undefined)
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  return headers;
}

async function toRequest(message: IncomingMessage): Promise<Request> {
  const headers = headersOf(message);
  const method = message.method ?? "GET";
  const body =
    method === "GET" || method === "HEAD" ? undefined : await text(message);
  if (body !== undefined && body.length > MAX_BODY)
    throw new Error("The request is too large");
  return new Request(
    new URL(message.url ?? "/", `http://${headers.get("host") ?? "localhost"}`),
    { method, headers, body: body ?? null }
  );
}

async function answer(
  message: IncomingMessage,
  reply: ServerResponse
): Promise<void> {
  try {
    const response = await handle(await toRequest(message));
    reply.writeHead(response.status, Object.fromEntries(response.headers));
    reply.end(Buffer.from(await response.arrayBuffer()));
  } catch (error: unknown) {
    reply.writeHead(400, { "content-type": "text/plain" }).end(String(error));
  }
}

createServer((message, reply) => {
  void answer(message, reply);
}).listen(env.TRAINING_GROUND_PORT, env.TRAINING_GROUND_HOST, () => {
  console.log(
    `Training ground on http://${env.TRAINING_GROUND_HOST}:${String(env.TRAINING_GROUND_PORT)}`
  );
});
