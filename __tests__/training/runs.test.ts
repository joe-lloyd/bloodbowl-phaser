import { readFileSync, utimesSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { TALLIES } from "../../src/simulation/telemetry";
import { TOOLS } from "../../training/boundary/schemas";
import { STOP } from "../../training/server/jobs";
import { mcpServer } from "../../training/server/mcp";
import {
  flaggedLab,
  HEAD,
  SAVED_AT,
  server,
  teamGames,
  writeFiles,
} from "./trainingServer";

const BRAVER = {
  name: "Braver Halflings",
  note: "Hit harder.",
  layers: { weights: { casualtyHit: 60 } },
};

const TEAM_GAMES = teamGames(5, [
  { roster: "Dwarf", ma: 4, candidate: 0, frozen: 0.5 },
  { roster: "Halfling", ma: 7, candidate: 1, frozen: 0.25 },
]);

const steady = (value: number) => ({ value, low: value, high: value });
const BOTH = ["Dwarf", "Halfling"];
const unscored = (
  [id, label]: [string, string],
  rosters: string[],
  value: number
) => ({
  id,
  label,
  games: rosters.length * 5,
  change: steady(value),
  scored: false,
  flagged: false,
  rosters,
});
const BUCKETS = [
  unscored(["mean_ma:low", "Mean MA under 5.5"], ["Dwarf"], -0.5),
  unscored(["mean_ma:high", "Mean MA 6.1 or more"], ["Halfling"], 0.75),
  unscored(["mean_st:mid", "Mean ST 3 to 3.25"], BOTH, 0.125),
  unscored(["mean_av:high", "Mean AV 8.9 or more"], BOTH, 0.125),
  unscored(["dodge_share:none", "No Dodge"], BOTH, 0.125),
  unscored(["big_guys:none", "No big guy, ST 5+"], BOTH, 0.125),
  unscored(["passer:no", "No passer, PA 3+ or Pass"], BOTH, 0.125),
  unscored(["stunty_share:none", "No Stunty"], BOTH, 0.125),
  unscored(["depleted:no", "Full squad"], BOTH, 0.125),
];

const lowMa = (body: unknown) =>
  TOOLS.judge_candidate.output
    .parse(body)
    .buckets.find((bucket) => bucket.id === "mean_ma:low");

const SCORECARD = {
  kind: "lab",
  stage: "pilot",
  gameType: "sevens",
  games: 10,
  pooled: steady(0.0625),
  buckets: BUCKETS,
  rosters: [
    {
      roster: "Dwarf",
      games: 5,
      blocks: 5,
      change: -0.5,
      interval: { low: -0.5, high: -0.5 },
    },
    {
      roster: "Halfling",
      games: 5,
      blocks: 5,
      change: 0.75,
      interval: { low: 0.75, high: 0.75 },
    },
  ],
};

const finishLab = (folder: string) => {
  writeFiles(folder, {
    "report/team-games.csv": TEAM_GAMES,
    exit: "0\n",
  });
};

async function pilot() {
  const run = server();
  await run.call("save_candidate", BRAVER);
  const started = await run.call("start_run", {
    kind: "pilot",
    candidate: "braver-halflings",
    gameType: "sevens",
  });
  const [first] = run.launched;
  if (!first) throw new Error("Nothing was launched");
  return { ...run, started, first };
}

describe("training ground runs", () => {
  it("starts a pilot of a saved candidate on Daily Driver and follows it to its scorecard", async () => {
    const { call, started, first, finish, dir } = await pilot();
    const folder = path.join(dir, "runs", "pilot-20261128-120000");

    expect(started).toEqual({
      status: 200,
      body: {
        id: "pilot-20261128-120000",
        request: {
          kind: "pilot",
          candidate: "braver-halflings",
          gameType: "sevens",
        },
        candidateName: "Braver Halflings",
        seed: null,
        startedAt: SAVED_AT,
        state: "running",
        progress: { stage: "pilot", done: 0, total: 0 },
        log: [],
        result: null,
      },
    });
    expect(first.folder).toBe(folder);
    expect(first.job.args).toEqual([folder, "pilot", "pilot"]);
    expect(first.job.env).toEqual({
      BB7_WEIGHTS: path.join(folder, "candidate.json"),
      BB7_LAB_TAG: "pilot-20261128-120000",
      BB7_GAME_TYPE: "sevens",
      BB7_ROSTERS: "",
    });
    expect(readFileSync(path.join(folder, "candidate.json"), "utf8")).toBe(
      readFileSync(path.join(dir, "braver-halflings.json"), "utf8")
    );

    writeFiles(folder, {
      log: 'lab contracts passed\n{"done":40,"total":192,"seconds":12.5}\n',
    });
    const halfway = await call("get_run", { id: "pilot-20261128-120000" });
    expect(halfway.body).toMatchObject({
      state: "running",
      progress: { stage: "pilot", done: 40, total: 192 },
      log: ["lab contracts passed", '{"done":40,"total":192,"seconds":12.5}'],
    });

    finishLab(folder);
    finish(1001);
    const done = await call("get_run", { id: "pilot-20261128-120000" });
    expect(done.body).toMatchObject({ state: "finished", result: SCORECARD });
  });

  it("keeps a run and its result after the server restarts", async () => {
    const { dir, first, finish } = await pilot();
    finishLab(first.folder);
    finish(1001);

    const restarted = server(dir);

    const listed = await restarted.call("list_runs", {});
    expect(listed.body).toEqual({
      runs: [
        {
          id: "pilot-20261128-120000",
          request: {
            kind: "pilot",
            candidate: "braver-halflings",
            gameType: "sevens",
          },
          candidateName: "Braver Halflings",
          seed: null,
          startedAt: SAVED_AT,
          state: "finished",
          progress: { stage: "pilot", done: 0, total: 0 },
        },
      ],
    });
    const run = await restarted.call("get_run", {
      id: "pilot-20261128-120000",
    });
    expect(run.body).toMatchObject({ state: "finished", result: SCORECARD });
  });

  it("marks a run that stopped without finishing as failed and shows why", async () => {
    const { call, first, finish } = await pilot();
    writeFiles(first.folder, {
      log: "Commit acquisition inputs before exporting them.\n",
      exit: "2\n",
    });
    finish(1001);

    const run = await call("get_run", { id: "pilot-20261128-120000" });

    expect(run.body).toMatchObject({
      state: "failed",
      log: ["Commit acquisition inputs before exporting them."],
      result: null,
    });
  });

  it("judges a candidate across game types from its latest runs of the current weights", async () => {
    const { call, first, finish } = await pilot();
    finishLab(first.folder);
    finish(1001);
    const study = await call("start_run", {
      kind: "study",
      candidate: "braver-halflings",
      gameType: "gutter-bowl",
      rosters: ["Dwarf", "Halfling"],
    });
    expect(study.body).toMatchObject({
      id: "study-20261128-120000",
      seed: 2_000_000_000,
    });

    const judged = await call("judge_candidate", { id: "braver-halflings" });

    expect(judged.body).toEqual({
      candidate: "braver-halflings",
      gameTypes: [
        {
          gameType: "sevens",
          run: { id: "pilot-20261128-120000", kind: "pilot" },
          games: 10,
          change: steady(0.0625),
        },
        { gameType: "gutter-bowl", run: null, games: 0, change: null },
        { gameType: "street-bowl", run: null, games: 0, change: null },
        { gameType: "beach-bowl", run: null, games: 0, change: null },
      ],
      pooled: steady(0.0625),
      buckets: BUCKETS.map((bucket) => ({
        ...bucket,
        replication: null,
        replicationRunning: false,
        replicationStopped: false,
      })),
      featuresRecorded: true,
      verdict: "incomplete",
      reasons: [],
    });

    await call("save_candidate", {
      ...BRAVER,
      layers: { weights: { casualtyHit: 70 } },
    });
    const edited = await call("judge_candidate", { id: "braver-halflings" });
    expect(edited.body).toMatchObject({
      pooled: null,
      verdict: "incomplete",
      buckets: [],
      reasons: [],
    });
  });

  it("flags a team-feature bucket wholly below zero and fails it when its replication agrees", async () => {
    const { call, first, finish } = await pilot();
    writeFiles(first.folder, {
      "report/team-games.csv": teamGames(60, [
        { roster: "Dwarf", ma: 4, candidate: 0, frozen: 0.5 },
        { roster: "Halfling", ma: 7, candidate: 1, frozen: 0.5 },
      ]),
      exit: "0\n",
    });
    finish(1001);
    const flagged = await call("judge_candidate", { id: "braver-halflings" });
    expect(flagged.body).toMatchObject({
      pooled: steady(0),
      verdict: "incomplete",
      reasons: [
        "Mean MA under 5.5 is wholly below zero; replicate it on fresh seeds.",
      ],
    });
    expect(lowMa(flagged.body)).toEqual({
      id: "mean_ma:low",
      label: "Mean MA under 5.5",
      games: 60,
      change: steady(-0.5),
      scored: true,
      flagged: true,
      rosters: ["Dwarf"],
      replication: null,
      replicationRunning: false,
      replicationStopped: false,
    });

    const replication = await call("start_run", {
      kind: "study",
      candidate: "braver-halflings",
      gameType: "sevens",
      rosters: ["Dwarf"],
      replicates: "mean_ma:low",
    });
    expect(replication.body).toMatchObject({ id: "study-20261128-120000" });
    writeFiles(path.join(path.dirname(first.folder), "study-20261128-120000"), {
      "report/team-games.csv": teamGames(8, [
        { roster: "Dwarf", ma: 4, candidate: 0, frozen: 0.5 },
      ]),
      exit: "0\n",
    });
    finish(1002);

    const judged = await call("judge_candidate", { id: "braver-halflings" });
    expect(judged.body).toMatchObject({
      gameTypes: [
        { gameType: "sevens", run: { id: "pilot-20261128-120000" } },
        { run: null },
        { run: null },
        { run: null },
      ],
      verdict: "fails",
      reasons: [
        "Mean MA under 5.5 is wholly below zero in the lab and in its replication.",
      ],
    });
    expect(lowMa(judged.body)?.replication).toEqual({
      games: 8,
      change: steady(-0.5),
      stands: true,
    });
  });

  it("holds the verdict while any study of a bucket's replication is still running", async () => {
    const { call, launched, finish } = await pilot();
    const gameTypes = ["sevens", "street-bowl", "gutter-bowl", "beach-bowl"];
    for (const gameType of gameTypes.slice(1))
      await call("start_run", {
        kind: "pilot",
        candidate: "braver-halflings",
        gameType,
      });
    for (const [i, gameType] of gameTypes.entries()) {
      writeFiles(launched[i]?.folder ?? "", {
        "report/team-games.csv": flaggedLab(gameType),
        exit: "0\n",
      });
      finish(1001 + i);
    }
    for (const gameType of gameTypes)
      await call("start_run", {
        kind: "study",
        candidate: "braver-halflings",
        gameType,
        rosters: ["Dwarf"],
        replicates: "mean_ma:low",
      });
    const replicate = (i: number, dwarf: number) => {
      writeFiles(launched[4 + i]?.folder ?? "", {
        "report/team-games.csv": teamGames(
          8,
          [{ roster: "Dwarf", ma: 4, candidate: dwarf, frozen: 0.5 }],
          gameTypes[i]
        ),
        exit: "0\n",
      });
      finish(1005 + i);
    };
    replicate(0, 0.5);

    const partial = await call("judge_candidate", { id: "braver-halflings" });
    expect(partial.body).toMatchObject({
      pooled: steady(0),
      verdict: "replicate",
    });
    expect(lowMa(partial.body)).toMatchObject({
      flagged: true,
      replication: null,
      replicationRunning: true,
    });

    for (const i of [1, 2, 3]) replicate(i, 0);
    const judged = await call("judge_candidate", { id: "braver-halflings" });
    expect(judged.body).toMatchObject({ verdict: "fails" });
    expect(lowMa(judged.body)).toMatchObject({
      replication: { games: 32, stands: true },
      replicationRunning: false,
    });
  });

  it("scores a report saved before features on pooled, game types and rosters", async () => {
    const { call, first, finish } = await pilot();
    writeFiles(first.folder, {
      "report/team-games.csv": [
        "game,block,policy,roster,points",
        ...["b1", "b2", "b3", "b4", "b5"].flatMap((block) => [
          `${block}a,${block},candidate,Halfling,1`,
          `${block}a,${block},frozen,Dwarf,0`,
          `${block}b,${block},frozen,Halfling,0.5`,
          `${block}b,${block},candidate,Dwarf,0.5`,
        ]),
      ].join("\n"),
      exit: "0\n",
    });
    finish(1001);

    const run = await call("get_run", { id: "pilot-20261128-120000" });
    expect(run.body).toMatchObject({
      state: "finished",
      result: {
        games: 10,
        pooled: steady(0.25),
        buckets: [],
        featuresRecorded: false,
        rosters: [
          { roster: "Dwarf", change: 0.5 },
          { roster: "Halfling", change: 0.5 },
        ],
      },
    });
    const judged = await call("judge_candidate", { id: "braver-halflings" });
    expect(judged.body).toMatchObject({
      gameTypes: [
        { gameType: "sevens", games: 10, change: steady(0.25) },
        {},
        {},
        {},
      ],
      pooled: steady(0.25),
      buckets: [],
      featuresRecorded: false,
      verdict: "incomplete",
      reasons: [],
    });
  });

  it("starts a study of chosen rosters and the full lab, each on fresh seeds", async () => {
    const { call, launched, dir } = await pilot();
    await call("start_run", {
      kind: "study",
      candidate: "braver-halflings",
      gameType: "street-bowl",
      rosters: ["Wood Elf", "Dwarf"],
    });
    await call("start_run", { kind: "full", candidate: "braver-halflings" });

    const study = path.join(dir, "runs", "study-20261128-120000");
    const full = path.join(dir, "runs", "full-20261128-120000");
    expect(launched.slice(1).map(({ job }) => job.args)).toEqual([
      [study, "study", "study"],
      [full, "full", "confirmation"],
    ]);
    expect(launched.slice(1).map(({ job }) => job.env)).toEqual([
      {
        BB7_CONFIRMATION_SEED_BASE: "2000000000",
        BB7_HEURISTIC_SEED_BASE: "2002000000",
        BB7_WEIGHTS: path.join(study, "candidate.json"),
        BB7_LAB_TAG: "study-20261128-120000",
        BB7_GAME_TYPE: "street-bowl",
        BB7_ROSTERS: "Wood Elf,Dwarf",
      },
      {
        BB7_CONFIRMATION_SEED_BASE: "2004000000",
        BB7_HEURISTIC_SEED_BASE: "2006000000",
        BB7_WEIGHTS: path.join(full, "candidate.json"),
        BB7_LAB_TAG: "full-20261128-120000",
        BB7_GAME_TYPE: "sevens",
        BB7_ROSTERS: "",
      },
    ]);
  });
});

describe("training ground fleet runs", () => {
  it("starts a coverage run on the fleet and cancels it on every machine", async () => {
    const { call, launched, stopped, dir } = server();
    const started = await call("start_run", {
      kind: "coverage",
      gameType: "deathbowl",
      games: 64,
    });
    const folder = path.join(dir, "runs", "coverage-20261128-120000");
    expect(started.body).toMatchObject({ seed: 2_000_000, state: "running" });
    expect(launched[0]?.job.args).toEqual([
      folder,
      "coverage-20261128-120000",
      "coverage",
      "64",
      "2000000",
      "scripts/coach/action-coverage/run.ts",
      "--game-type",
      "deathbowl",
    ]);

    const cancelled = await call("cancel_run", {
      id: "coverage-20261128-120000",
    });

    expect(cancelled.body).toMatchObject({ state: "cancelled" });
    expect(stopped).toEqual([1001]);
    expect(launched[1]?.job).toEqual({
      script: STOP,
      args: ["coverage-20261128-120000"],
      env: { FLEET: path.join(dir, "fleet", "fleet.sh") },
    });
    const again = await call("cancel_run", { id: "coverage-20261128-120000" });
    expect(again).toEqual({
      status: 400,
      body: { error: "coverage-20261128-120000 is not running" },
    });
  });

  it("reads a finished Deathbowl bench's place gain", async () => {
    const { call, launched, finish } = server();
    await call("start_run", {
      kind: "bench",
      coach: "planner",
      vs: "heuristic",
      games: 8,
    });
    const folder = launched[0]?.folder ?? "";
    writeFiles(folder, {
      "bench.json": JSON.stringify({
        summary: {
          coach: "planner",
          vs: "heuristic",
          matches: 8,
          fullTime: 7,
          meanPlace: { coach: 2.25, vs: 2.75 },
          placeGain: { mean: 0.5, low: -0.25, high: 1.25 },
          meanPoints: { coach: 6, vs: 4 },
        },
        results: [],
      }),
      exit: "0\n",
    });
    finish(1001);

    const run = await call("get_run", { id: "bench-20261128-120000" });

    expect(run.body).toMatchObject({
      request: { kind: "bench", coach: "planner", vs: "heuristic", games: 8 },
      seed: 1,
      state: "finished",
      result: {
        kind: "bench",
        matches: 8,
        fullTime: 7,
        placeGain: { value: 0.5, low: -0.25, high: 1.25 },
        meanPlace: { coach: 2.25, vs: 2.75 },
        meanPoints: { coach: 6, vs: 4 },
      },
    });
  });
});

const RECORDED_PILOT = readFileSync(
  path.join(import.meta.dirname, "fixtures", "street-bowl-pilot-log.txt"),
  "utf8"
);

describe("training ground run progress", () => {
  it("keeps a finished pilot's last count through its stage gate", async () => {
    const { call, first, finish } = await pilot();
    writeFiles(first.folder, { log: RECORDED_PILOT, exit: "0\n" });
    finish(1001);

    const listed = await call("list_runs", {});

    expect(listed.body).toMatchObject({
      runs: [
        {
          state: "finished",
          progress: { stage: "pilot", done: 192, total: 192 },
        },
      ],
    });
  });

  it("moves a full lab on to confirmation after the pilot's gate", async () => {
    const { call, launched } = await pilot();
    await call("start_run", { kind: "full", candidate: "braver-halflings" });
    const full = launched[1];
    if (!full) throw new Error("The full lab was not launched");
    writeFiles(full.folder, { log: RECORDED_PILOT });

    const run = await call("get_run", { id: "full-20261128-120000" });

    expect(run.body).toMatchObject({
      state: "running",
      progress: { stage: "confirmation", done: 0, total: 0 },
    });
  });
});

describe("training ground MCP discovery", () => {
  it("advertises start_run's inputs and starts a run with them", async () => {
    const { handlers, launched } = server();
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await mcpServer(handlers).connect(serverSide);
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientSide);

    const { tools } = await client.listTools();
    const start = tools.find(({ name }) => name === "start_run");

    expect(start?.inputSchema.required).toEqual(["kind"]);
    expect(Object.keys(start?.inputSchema.properties ?? {})).toEqual([
      "kind",
      "candidate",
      "gameType",
      "rosters",
      "replicates",
      "games",
      "coach",
      "vs",
    ]);
    expect(start?.inputSchema.properties?.["kind"]).toMatchObject({
      enum: ["pilot", "full", "study", "coverage", "bench"],
    });
    const started = await client.callTool({
      name: "start_run",
      arguments: { kind: "coverage", gameType: "deathbowl", games: 64 },
    });
    expect(started.isError).toBe(false);
    expect(launched.map(({ job }) => job.args.slice(1, 5))).toEqual([
      ["coverage-20261128-120000", "coverage", "64", "2000000"],
    ]);
    const refused = await client.callTool({
      name: "start_run",
      arguments: { kind: "pilot" },
    });
    expect(refused.isError).toBe(true);
    await client.close();
  });
});

const tallies = Object.fromEntries(TALLIES.map((tally) => [tally, 0]));

describe("training ground coverage", () => {
  it("finds the skills a roster held but never used, from the newest file with the game type", async () => {
    const { call, dir } = server();
    writeFiles(path.join(dir, "fleet", "runs", "cov"), {
      "merged.json": JSON.stringify({
        format: "bb7-coverage",
        gameTypes: {
          sevens: {
            seeds: [1, 2],
            rosters: {
              Goblin: {
                matches: 2,
                completed: 2,
                usage: {
                  tallies,
                  offered: {
                    "declare:blitz": 10,
                    "declare:foul": 3,
                    "place-player": 9,
                  },
                  chosen: { "declare:blitz": 4 },
                  skills: { Dodge: 5 },
                  rerolls: {},
                },
                held: { Dodge: 2, Animosity: 2 },
              },
            },
          },
        },
      }),
    });

    const written = new Date("2026-11-29T07:48:00.000Z");
    utimesSync(
      path.join(dir, "fleet", "runs", "cov", "merged.json"),
      written,
      written
    );

    const sevens = await call("get_coverage", {});
    const deathbowl = await call("get_coverage", { gameType: "deathbowl" });

    expect(sevens.body).toEqual({
      sources: [
        {
          id: "fleet/cov",
          label: "cov",
          modified: "2026-11-29T07:48:00.000Z",
          commit: null,
          gameTypes: ["sevens"],
        },
      ],
      source: "fleet/cov",
      head: HEAD,
      gameType: "sevens",
      matches: 2,
      neverUsedSkills: [
        {
          name: "Animosity",
          label: "Animosity",
          rosters: ["Goblin"],
          use: "prices",
        },
      ],
      neverChosenActions: [
        { name: "declare:foul", label: "foul", rosters: ["Goblin"] },
      ],
      rosters: [
        {
          roster: "Goblin",
          matches: 2,
          actions: [
            { name: "declare:blitz", label: "blitz", offered: 10, used: 4 },
            { name: "declare:foul", label: "foul", offered: 3, used: 0 },
          ],
          skills: [
            {
              name: "Animosity",
              label: "Animosity",
              offered: 2,
              used: 0,
              use: "prices",
            },
            {
              name: "Dodge",
              label: "Dodge",
              offered: 2,
              used: 5,
              use: "prices",
            },
          ],
        },
      ],
    });
    expect(deathbowl.body).toMatchObject({
      source: null,
      gameType: "deathbowl",
      matches: 0,
      rosters: [],
    });
  });

  it("shows the coverage played on the app's own commit before newer coverage from an older one", async () => {
    const { call, dir } = server();
    const coverage = JSON.stringify({
      format: "bb7-coverage",
      gameTypes: { sevens: { seeds: [1], rosters: {} } },
    });
    const fleet = path.join(dir, "fleet", "runs");
    writeFiles(path.join(fleet, "current"), {
      "merged.json": coverage,
      sha: `${HEAD} /trees/current\n`,
    });
    writeFiles(path.join(fleet, "older"), {
      "merged.json": coverage,
      sha: "9cb2517cb125b4c2a69154da72839be6783bfacc /trees/older\n",
    });
    const touch = (name: string, at: string) => {
      utimesSync(
        path.join(fleet, name, "merged.json"),
        new Date(at),
        new Date(at)
      );
    };
    touch("current", "2026-11-29T07:48:00.000Z");
    touch("older", "2026-12-01T07:48:00.000Z");

    const view = await call("get_coverage", {});

    expect(view.body).toMatchObject({
      source: "fleet/current",
      head: HEAD,
      sources: [
        {
          id: "fleet/older",
          commit: "9cb2517cb125b4c2a69154da72839be6783bfacc",
        },
        { id: "fleet/current", commit: HEAD },
      ],
    });
  });
});
