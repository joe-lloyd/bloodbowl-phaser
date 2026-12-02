import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  claimPair,
  queueStatus,
  registerHost,
  releaseHost,
  storeFile,
} from "../../src/boundary/labQueue";
import { parseJson } from "../../src/boundary/json";
import { parseShardManifest } from "../../src/boundary/labQueue";
import { z } from "zod";
import { queueHandler } from "../../scripts/coach/policy-study/queueServer";
import { mergeShards } from "../../scripts/coach/policy-study/merge";

const PAIRS = ["p1", "p2", "p3"];
const jobs = PAIRS.flatMap((pair) =>
  [0, 1].map((leg) => ({ id: `${pair}-${String(leg)}`, pair, leg }))
);
const manifest = (host: string, sourceDigest = "abc") => ({
  format: "bb7-policy-study-v1",
  host,
  node: "v24",
  workers: 2,
  sourceDigest,
  jobs,
});
const game = (id: string, score = 1) =>
  new TextEncoder().encode(JSON.stringify({ id, score }));

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const step of cleanup.splice(0)) step();
});

function scratch() {
  const dir = mkdtempSync(path.join(tmpdir(), "policy-queue-"));
  cleanup.push(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

async function serve(pairs = Infinity) {
  const root = scratch();
  const handle = queueHandler({ root, pairs });
  const server: Server = createServer((request, response) => {
    void handle(request, response);
  });
  await new Promise<void>((ready) => server.listen(0, ready));
  cleanup.push(() => {
    server.close();
  });
  const address = server.address();
  if (typeof address !== "object" || address === null)
    throw new Error("The queue is not listening");
  return { root, url: `http://127.0.0.1:${String(address.port)}/sevens` };
}

const store = (url: string, host: string, id: string) =>
  storeFile(`${url}/${host}/games/${id}.json`, game(id));

describe("the lab's pull queue", () => {
  it("hands each pair to one host in order, then nothing", async () => {
    const { url } = await serve();
    await registerHost(url, { host: "dd", manifest: manifest("dd") });
    await registerHost(url, { host: "hasaki", manifest: manifest("hasaki") });

    const claims = [
      await claimPair(url, "dd"),
      await claimPair(url, "hasaki"),
      await claimPair(url, "dd"),
      await claimPair(url, "hasaki"),
    ];

    expect(claims).toEqual(["p1", "p2", "p3", null]);
  });

  it("serves only the first pairs when given a pair limit", async () => {
    const { url } = await serve(2);
    await registerHost(url, { host: "dd", manifest: manifest("dd") });

    const claims = [
      await claimPair(url, "dd"),
      await claimPair(url, "dd"),
      await claimPair(url, "dd"),
    ];

    expect(claims).toEqual(["p1", "p2", null]);
  });

  it("refuses a host that runs other code", async () => {
    const { url } = await serve();
    await registerHost(url, { host: "dd", manifest: manifest("dd") });

    await expect(
      registerHost(url, { host: "wm", manifest: manifest("wm", "other") })
    ).rejects.toThrow("wm differs from the queue on sourceDigest");
  });

  it("takes results only from the host that claimed the pair, once", async () => {
    const { url } = await serve();
    await registerHost(url, { host: "dd", manifest: manifest("dd") });
    await registerHost(url, { host: "wm", manifest: manifest("wm") });
    await claimPair(url, "dd");

    await expect(store(url, "wm", "p1-0")).rejects.toThrow(
      "p1 is not claimed by wm"
    );
    await store(url, "dd", "p1-0");
    await store(url, "dd", "p1-0");
    await expect(
      storeFile(`${url}/dd/games/p1-0.json`, game("p1-0", 2))
    ).rejects.toThrow("p1-0 is already stored with other content");
    await expect(
      storeFile(`${url}/dd/games/p1-1.json`, game("p1-0"))
    ).rejects.toThrow("p1-1.json holds another game");
  });

  it("tells a host which games it still owes when it registers again", async () => {
    const { url } = await serve();
    await registerHost(url, { host: "dd", manifest: manifest("dd") });
    await claimPair(url, "dd");
    await claimPair(url, "dd");
    for (const id of ["p1-0", "p1-1", "p2-0"]) await store(url, "dd", id);

    const owed = await registerHost(url, {
      host: "dd",
      manifest: manifest("dd"),
    });

    expect(owed).toEqual(["p2-1"]);
    expect(await queueStatus(url)).toEqual({
      pairs: 3,
      free: 1,
      hosts: { dd: { claimed: 2, finished: 1 } },
    });
  });

  it("releases a lost host's unfinished pairs to the others", async () => {
    const { url } = await serve();
    await registerHost(url, { host: "dd", manifest: manifest("dd") });
    await registerHost(url, { host: "lrm", manifest: manifest("lrm") });
    await claimPair(url, "lrm");
    await store(url, "lrm", "p1-0");

    const released = await releaseHost(url, "lrm");

    expect([released, await claimPair(url, "dd")]).toEqual([["p1"], "p1"]);
    await expect(store(url, "lrm", "p1-1")).rejects.toThrow(
      "p1 is not claimed by lrm"
    );
  });
});

function shard(dir: string, played: string[], digest = "abc") {
  const name = path.basename(dir);
  mkdirSync(path.join(dir, "games"), { recursive: true });
  writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify(manifest(name, digest))
  );
  for (const id of played)
    writeFileSync(path.join(dir, "games", id + ".json"), game(id));
  return dir;
}

describe("merging the hosts' results", () => {
  it("joins every job once and records the host of each pair", () => {
    const root = scratch();
    const dd = shard(path.join(root, "dd"), ["p1-0", "p1-1", "p3-0", "p3-1"]);
    const wm = shard(path.join(root, "wm"), ["p2-0", "p2-1"]);
    const out = path.join(root, "merged");

    const games = mergeShards({ out, shards: [dd, wm], pairs: Infinity });

    const hosts = Object.entries(
      parseJson(
        readFileSync(path.join(out, "shards.json"), "utf8"),
        z.record(z.string(), z.looseObject({ host: z.string() }))
      )
    ).map(([pair, row]) => [pair, row.host]);
    expect([games, readdirSync(path.join(out, "games")).length]).toEqual([
      6, 6,
    ]);
    expect(hosts).toEqual([
      ["p1", "dd"],
      ["p2", "wm"],
      ["p3", "dd"],
    ]);
  });

  it("keeps only the first pairs of a pilot, manifest included", () => {
    const root = scratch();
    const dd = shard(path.join(root, "dd"), ["p1-0", "p1-1", "p3-0"]);
    const wm = shard(path.join(root, "wm"), ["p2-0", "p2-1"]);
    const out = path.join(root, "pilot");

    mergeShards({ out, shards: [dd, wm], pairs: 2 });

    const merged = parseShardManifest(
      readFileSync(path.join(out, "manifest.json"), "utf8")
    );
    expect(merged.jobs.map((job) => job.id)).toEqual([
      "p1-0",
      "p1-1",
      "p2-0",
      "p2-1",
    ]);
  });

  it("refuses a job played twice or never", () => {
    const root = scratch();
    const twice = [
      shard(path.join(root, "a"), [
        "p1-0",
        "p1-1",
        "p2-0",
        "p2-1",
        "p3-0",
        "p3-1",
      ]),
      shard(path.join(root, "b"), ["p1-0"]),
    ];
    const never = [
      shard(path.join(root, "c"), ["p1-0", "p1-1", "p2-0", "p2-1"]),
    ];

    expect(() =>
      mergeShards({ out: path.join(root, "x"), shards: twice, pairs: 3 })
    ).toThrow("p1-0: played in 2 shards");
    expect(() =>
      mergeShards({ out: path.join(root, "y"), shards: never, pairs: 3 })
    ).toThrow("p3-0: played in 0 shards");
  });

  it("refuses shards built from other code", () => {
    const root = scratch();
    const shards = [
      shard(path.join(root, "a"), ["p1-0", "p1-1"]),
      shard(path.join(root, "b"), ["p2-0", "p2-1"], "other"),
    ];

    expect(() =>
      mergeShards({ out: path.join(root, "x"), shards, pairs: 2 })
    ).toThrow("shards differ on sourceDigest");
  });
});
