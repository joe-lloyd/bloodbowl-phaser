import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DiceController } from "../../src/game/controllers/DiceController";
import { EventBus } from "../../src/services/EventBus";
import { SyncedDice } from "../../src/services/rng/SyncedDice";
import { type IRNGService, RNGService } from "../../src/services/rng/RNGService";
import { studySchedule } from "../../scripts/coach/catalogue-study/schedule";
import { playStudyGame } from "../../scripts/coach/catalogue-study/play";
import { replayStudyTrace } from "../../scripts/coach/catalogue-study/replay";
import { fixtureValue } from "../../src/testing/fixtureValue";

const dice = (seed: number, turn = () => "turn-3") =>
  new DiceController(new EventBus(), new SyncedDice(seed, turn));

const dodge = (controller: DiceController) =>
  controller.rollSkillCheck({
    reason: "Dodge",
    target: 3,
    modifier: 0,
    playerName: "Lineman",
    teamId: "team1",
  }).roll;

const roll = (seed: number, turn: string) => {
  const controller = dice(seed, () => turn);
  return Array.from({ length: 12 }, () => dodge(controller));
};

describe("synced dice", () => {
  it("gives the fourth dodge of a turn the same die whatever was rolled before it", () => {
    const quiet = dice(41);
    const busy = dice(41);
    const quietDodges = [dodge(quiet), dodge(quiet), dodge(quiet), dodge(quiet)];
    busy.rollArmorCheck({ av: 9, teamId: "team2" });
    const busyDodges = [dodge(busy)];
    busy.rollSkillCheck({ reason: "Rush", target: 2, modifier: 0, teamId: "team1" });
    busy.rollBlockDice(2, "team1");
    busyDodges.push(dodge(busy), dodge(busy));
    busy.rollD6("Pro (Blitzer)", "team1");
    busyDodges.push(dodge(busy));
    expect(busyDodges).toEqual(quietDodges);
  });

  it("rolls fresh dice in another turn and for another seed", () => {
    expect(roll(41, "turn-3")).toEqual(roll(41, "turn-3"));
    expect(roll(41, "turn-4")).not.toEqual(roll(41, "turn-3"));
    expect(roll(42, "turn-3")).not.toEqual(roll(41, "turn-3"));
  });

  it("rolls every face equally often and independently of the die before", () => {
    const faces = Array.from({ length: 6 }, () => 0);
    const pairs = Array.from({ length: 36 }, () => 0);
    for (let seed = 0; seed < 600; seed++) {
      const controller = dice(seed);
      let previous = dodge(controller);
      for (let n = 0; n < 60; n++) {
        const roll = dodge(controller);
        faces[roll - 1] = (faces[roll - 1] ?? 0) + 1;
        const cell = (previous - 1) * 6 + roll - 1;
        pairs[cell] = (pairs[cell] ?? 0) + 1;
        previous = roll;
      }
    }
    for (const count of faces) expect(Math.abs(count - 6000)).toBeLessThan(400);
    for (const count of pairs) expect(Math.abs(count - 1000)).toBeLessThan(160);
  });

  it("leaves plain dice as they were", () => {
    const labelled: IRNGService = new RNGService(9);
    const plain = new RNGService(9);
    const rolls = Array.from({ length: 8 }, () => labelled.rollDie(6, "skill:Dodge:team1"));
    expect(rolls).toEqual(Array.from({ length: 8 }, () => plain.rollDie(6)));
  });

  it("replays a lab game played on synced dice exactly", async () => {
    const out = mkdtempSync(path.join(tmpdir(), "bb7-synced-"));
    try {
      const job = fixtureValue(
        studySchedule().find((j) => j.cohort === "calibration")
      );
      const plain = await playStudyGame(job, out);
      const synced = await playStudyGame({ ...job, id: `${job.id}-synced`, syncedDice: true }, out);
      expect(synced.completed).toBe(true);
      expect(synced.findings).toEqual([]);
      expect(synced.commands).not.toBe(plain.commands);
      const replayed = await replayStudyTrace(path.join(out, "traces", `${job.id}-synced.json.gz`));
      expect(replayed.commands).toBe(synced.commands);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 120_000);
});
