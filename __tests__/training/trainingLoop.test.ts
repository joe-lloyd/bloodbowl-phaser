import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STOP } from "../../training/server/jobs";
import { SAVED_AT, server, writeFiles } from "./trainingServer";

const LOOP = "loop-20261128-120000";
const ROUND = `training/${LOOP}/rounds/001`;
const GRADIENT = `${ROUND}/01-gradient`;
const CONFIRM = `${ROUND}/02-confirm`;

const unit = (n: number, plus: number[], minus: number[]) =>
  JSON.stringify({ unit: n, plus, minus, excluded: false });

const PAIRS = [
  unit(1, [1, 1, 1, 0.5], [0, 0.5, 0, 0]),
  unit(2, [1, 0.5, 1, 1], [0.5, 0, 0, 0.5]),
  unit(3, [1, 1, 0.5, 1], [0, 0, 0.5, 0]),
].join("\n");

const SUMMARY = (points: number) =>
  JSON.stringify({
    comparisons: {
      overall: { games: 40, points, ci: [points - 0.02, points + 0.02] },
    },
    rosters: [
      { roster: "Dwarf", games_per_policy: 20, points_delta: -0.4 },
      { roster: "Orc", games_per_policy: 20, points_delta: 0.4 },
    ],
  });

const BLOCKS = ["b1", "b2", "b3", "b4", "b5"];
const teamGames = (dwarf: number) =>
  [
    "game,block,policy,roster,points",
    ...BLOCKS.flatMap((block) => [
      `${block}a,${block},candidate,Dwarf,${String(dwarf)}`,
      `${block}a,${block},frozen,Orc,${String(1 - dwarf)}`,
      `${block}b,${block},frozen,Dwarf,0.5`,
      `${block}b,${block},candidate,Orc,0.5`,
    ]),
  ].join("\n");

const use = { matches: 4, actions: { "declare:move": 4 }, skills: {} };
const VARIETY = JSON.stringify({
  format: "bb7-variety",
  rosters: {
    Dwarf: BLOCKS.map((block) => ({ block, candidate: use, frozen: use })),
  },
});

const finishLab = (folder: string, points: number, dwarf: number) => {
  writeFiles(folder, {
    "report/summary.json": SUMMARY(points),
    "report/team-games.csv": teamGames(dwarf),
    "report/variety.json": VARIETY,
    exit: "0\n",
  });
};

async function started(rounds = 1) {
  const run = server();
  const body = { gameType: "street-bowl", rounds, games: 200 };
  const reply = await run.call("start_training", body);
  return { ...run, reply };
}

async function gradientDone(run: Awaited<ReturnType<typeof started>>) {
  await run.training.tick();
  writeFiles(path.join(run.dir, GRADIENT), {
    "pairs.jsonl": PAIRS,
    exit: "0\n",
  });
  run.finish(1001);
  await run.training.tick();
}

describe("training loop", () => {
  it("starts a loop that plays plus and minus versions on the fleet", async () => {
    const run = await started();
    expect(run.reply).toEqual({
      status: 200,
      body: {
        state: "running",
        loop: {
          id: LOOP,
          request: {
            gameType: "street-bowl",
            rounds: 1,
            games: 200,
            from: null,
          },
          startedAt: SAVED_AT,
          ended: null,
        },
        pause: null,
        rounds: [],
      },
    });

    await run.training.tick();

    const [job] = run.launched;
    const folder = path.join(run.dir, GRADIENT);
    expect(job?.folder).toBe(folder);
    expect(job?.job.args.slice(0, 9)).toEqual([
      folder,
      `${LOOP}-r1-01-gradient`,
      "pairs",
      "25",
      "1800000000",
      "scripts/coach/training-loop/pairs.ts",
      "--game-type",
      "street-bowl",
      "--center",
    ]);
    const current = await run.call("get_training", {});
    expect(current.body).toMatchObject({
      state: "running",
      rounds: [
        {
          round: 1,
          gameType: "street-bowl",
          state: "playing",
          seeds: { gradient: 1_800_000_000, confirmation: null },
          gradient: null,
        },
      ],
    });
  });

  it("steps towards the better side and confirms the step on fresh lab seeds", async () => {
    const run = await started();
    await gradientDone(run);

    const confirm = run.launched[1];
    const folder = path.join(run.dir, CONFIRM);
    expect(confirm?.job.args).toEqual([folder, "study", "study"]);
    expect(confirm?.job.env).toMatchObject({
      BB7_CONFIRMATION_SEED_BASE: "2000500000",
      BB7_LAB_TAG: `${LOOP}-r1-02-confirm`,
      BB7_GAME_TYPE: "street-bowl",
      BB7_ROSTERS: "",
    });
    const candidate = readFileSync(path.join(folder, "candidate.json"), "utf8");
    expect(candidate).toContain('"street-bowl": {\n      "safeScore"');
    expect(candidate).toContain('"safeMove": 0.934');
    expect(candidate).toContain('"Halfling": {\n      "safeMove": 0.82');
    const current = await run.call("get_training", {});
    expect(current.body).toMatchObject({
      rounds: [
        {
          state: "confirming",
          seeds: { gradient: 1_800_000_000, confirmation: 2_000_500_000 },
          gradient: { units: 3, games: 24, change: 1.4166666666666667 },
        },
      ],
    });
  });

  it("keeps a step that passes the ship rule and the guard as a candidate", async () => {
    const run = await started();
    await gradientDone(run);
    finishLab(path.join(run.dir, CONFIRM), 0.55, 0.5);
    run.finish(1002);
    await run.training.tick();

    const current = await run.call("get_training", {});
    expect(current.body).toMatchObject({
      state: "finished",
      loop: { ended: { reason: "Played 1 of 1 rounds." } },
      rounds: [
        {
          state: "accepted",
          reason: "It passes the ship rule and the coverage guard.",
          candidate: "loop-20261128-120000-round-1",
          scorecard: { pooled: { value: 0.10000000000000009 } },
          guard: [
            {
              roster: "Dwarf",
              actions: {
                candidate: 1,
                current: 1,
                interval: { low: 0, high: 0 },
              },
            },
          ],
        },
      ],
    });
    const saved = await run.call("get_candidate", {
      id: "loop-20261128-120000-round-1",
    });
    expect(saved.body).toMatchObject({
      name: "Loop 20261128-120000 round 1",
      layers: { gameTypes: { "street-bowl": { safeMove: 0.934 } } },
    });
  });

  it("replicates a team below zero alone, then rejects the step when the flag stands", async () => {
    const run = await started();
    await gradientDone(run);
    finishLab(path.join(run.dir, CONFIRM), 0.55, 0);
    run.finish(1002);
    await run.training.tick();

    const replicate = run.launched[2];
    expect(replicate?.job.env).toMatchObject({
      BB7_CONFIRMATION_SEED_BASE: "2004500000",
      BB7_ROSTERS: "Dwarf",
    });
    finishLab(path.join(run.dir, ROUND, "03-replicate-dwarf"), 0.45, 0);
    run.finish(1003);
    await run.training.tick();

    const current = await run.call("get_training", {});
    expect(current.body).toMatchObject({
      rounds: [
        {
          state: "rejected",
          reason:
            "Dwarf is wholly below zero in the confirmation and its replication.",
          candidate: null,
          replications: [{ roster: "Dwarf", result: { stage: "study" } }],
        },
      ],
    });
  });

  it("keeps waiting on a round's job after the server restarts", async () => {
    const run = await started();
    await run.training.tick();
    const restarted = server(run.dir, run.fake);

    await restarted.training.tick();
    expect(run.launched).toHaveLength(1);
    writeFiles(path.join(run.dir, GRADIENT), {
      "pairs.jsonl": PAIRS,
      exit: "0\n",
    });
    run.finish(1001);
    await restarted.training.tick();

    expect(run.launched[1]?.folder).toBe(path.join(run.dir, CONFIRM));
    const current = await restarted.call("get_training", {});
    expect(current.body).toMatchObject({
      state: "running",
      rounds: [{ round: 1, state: "confirming" }],
    });
  });

  it("starts an interrupted round again from the last finished one", async () => {
    const run = await started(3);
    await gradientDone(run);
    finishLab(path.join(run.dir, CONFIRM), 0.4, 0.5);
    run.finish(1002);
    await run.training.tick();
    const second = path.join(
      run.dir,
      `training/${LOOP}/rounds/002/01-gradient`
    );
    writeFiles(second, { log: "half a round\n" });
    const rebooted = server(run.dir);

    await rebooted.training.tick();

    const [cleanup, again] = rebooted.launched;
    expect(cleanup?.job).toMatchObject({
      script: STOP,
      args: [`${LOOP}-r2-01-gradient`],
    });
    expect(again?.folder).toBe(second);
    expect(existsSync(path.join(second, "log"))).toBe(false);
    const current = await rebooted.call("get_training", {});
    expect(current.body).toMatchObject({
      rounds: [
        { round: 2, state: "playing", seeds: { gradient: 1_800_020_000 } },
        {
          round: 1,
          state: "rejected",
          reason: "The pooled change is -20.0, below zero.",
        },
      ],
    });
  });

  it("pauses while another lab job uses Daily Driver", async () => {
    const run = await started();
    run.daily.busy = "Another lab job is using Daily Driver.";
    await run.training.tick();

    expect(run.launched).toEqual([]);
    const paused = await run.call("get_training", {});
    expect(paused.body).toMatchObject({
      state: "paused",
      pause: "Another lab job is using Daily Driver.",
      rounds: [{ round: 1, state: "playing" }],
    });

    run.daily.busy = null;
    await run.training.tick();
    expect(run.launched).toHaveLength(1);
  });

  it("stops the loop and the job it is running", async () => {
    const run = await started();
    await run.training.tick();

    const stopped = await run.call("stop_training", {});

    expect(run.stopped).toEqual([1001]);
    expect(run.launched[1]?.job).toEqual({
      script: STOP,
      args: [`${LOOP}-r1-01-gradient`],
      env: { FLEET: path.join(run.dir, "fleet", "fleet.sh") },
    });
    expect(stopped.body).toMatchObject({
      state: "stopped",
      loop: { ended: { reason: "Stopped by request." } },
      rounds: [{ state: "stopped" }],
    });
    const again = await run.call("start_training", { gameType: "sevens" });
    expect(again.body).toMatchObject({ state: "running", rounds: [] });
  });
});
