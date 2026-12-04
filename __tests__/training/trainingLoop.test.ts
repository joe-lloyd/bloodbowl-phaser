import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { STOP } from "../../training/server/jobs";
import {
  CONFIRM,
  finishLab,
  GRADIENT,
  gradientDone,
  keptRound,
  LOOP,
  PAIRS,
  ROUND,
  started,
} from "./loopFixtures";
import { SAVED_AT, server, writeFiles } from "./trainingServer";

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
    expect(candidate).toContain('"rosters": {}');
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
    await keptRound(run);

    const current = await run.call("get_training", {});
    expect(current.body).toMatchObject({
      state: "finished",
      loop: { ended: { reason: "Played 1 of 1 rounds." } },
      rounds: [
        {
          state: "accepted",
          reason: "It passes the ship rule and the coverage guard.",
          candidate: "loop-20261128-120000-round-1",
          scorecard: { pooled: { value: 0.1875 } },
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

  it("writes the pull request text for a kept candidate", async () => {
    const run = await started();
    await keptRound(run);

    const reply = await run.call("get_pull_request_text", {
      id: "loop-20261128-120000-round-1",
    });

    const text = z
      .object({ title: z.string(), body: z.string() })
      .parse(reply.body);
    expect(text.title).toBe(
      "feat(coach): tune Street Bowl weights from training loop round 1"
    );
    expect(text.body.split("\n")).toEqual(
      expect.arrayContaining([
        "| Street Bowl | `safeMove` | 0.92 | 0.934 |",
        "### Round 1, Street Bowl",
        "- Confirmation: pooled change +18.8 (+18.8 to +18.8) in points share over 120 games, study seeds from 2000500000. No team-feature bucket was flagged.",
        "- Step: plus beat minus by +141.7 ± 8.3 over 24 fleet games, seeds from 1800000000.",
        "weights=$(mktemp)",
        `cat > "$weights" <<'JSON'`,
        'BB7_BASELINE=$(git rev-parse HEAD) BB7_WEIGHTS="$weights" BB7_GAME_TYPE=street-bowl BB7_CONFIRMATION_SEED_BASE=2000500000 BB7_LAB_TAG=repro-loop-20261128-120000-round-1-round-1 scripts/coach/policy-lab/daily-driver.sh study',
      ])
    );
    const missing = await run.call("get_pull_request_text", {
      id: "nothing-here",
    });
    expect(missing.status).toBe(400);
  });

  it("refuses the pull request text once the kept candidate is edited", async () => {
    const run = await started();
    await keptRound(run);
    const edited = await run.call("save_candidate", {
      name: "Loop 20261128-120000 round 1",
      note: "Edited by hand.",
      layers: {
        weights: {},
        gameTypes: { "street-bowl": { safeMove: 0.95 } },
      },
    });
    expect(edited.status).toBe(200);

    const reply = await run.call("get_pull_request_text", {
      id: "loop-20261128-120000-round-1",
    });

    expect(reply).toEqual({
      status: 400,
      body: {
        error:
          "Loop 20261128-120000 round 1 changed after the loop kept it, so the round's evidence is for other weights. Save the edit under a new name and run a study for it.",
      },
    });
  });

  it("reproduces only the last kept round of a game type, the one that played the candidate", async () => {
    const run = await started(2);
    await keptRound(run);
    await run.training.tick();
    const second = `training/${LOOP}/rounds/002`;
    writeFiles(path.join(run.dir, `${second}/01-gradient`), {
      "pairs.jsonl": PAIRS,
      exit: "0\n",
    });
    run.finish(1003);
    await run.training.tick();
    finishLab(path.join(run.dir, `${second}/02-confirm`), 0.5);
    run.finish(1004);
    await run.training.tick();

    const reply = await run.call("get_pull_request_text", {
      id: "loop-20261128-120000-round-2",
    });

    const { body } = z.object({ body: z.string() }).parse(reply.body);
    const studies = body
      .split("\n")
      .filter((line) => line.includes("daily-driver.sh study"));
    expect(studies).toEqual([
      'BB7_BASELINE=$(git rev-parse HEAD) BB7_WEIGHTS="$weights" BB7_GAME_TYPE=street-bowl BB7_CONFIRMATION_SEED_BASE=2004500000 BB7_LAB_TAG=repro-loop-20261128-120000-round-2-round-2 scripts/coach/policy-lab/daily-driver.sh study',
    ]);
  });

  it("replicates a team-feature bucket below zero on its rosters, then rejects the step when the flag stands", async () => {
    const run = await started();
    await gradientDone(run);
    finishLab(path.join(run.dir, CONFIRM), 0);
    run.finish(1002);
    await run.training.tick();

    const replicate = run.launched[2];
    expect(replicate?.job.env).toMatchObject({
      BB7_CONFIRMATION_SEED_BASE: "2004500000",
      BB7_ROSTERS: "Dwarf",
    });
    finishLab(path.join(run.dir, ROUND, "03-replicate-mean-ma-low"), 0);
    run.finish(1003);
    await run.training.tick();

    const current = await run.call("get_training", {});
    expect(current.body).toMatchObject({
      rounds: [
        {
          state: "rejected",
          reason:
            "Mean MA under 5.5 is wholly below zero in the confirmation and its replication.",
          candidate: null,
          replications: [{ bucket: "mean_ma:low", result: { stage: "study" } }],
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
    finishLab(path.join(run.dir, CONFIRM), 0.5, 0);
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
          reason: "The pooled change is -6.3, below zero.",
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
