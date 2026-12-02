import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createLuckLedger } from "../../scripts/coach/catalogue-study/luck";
import { playStudyGame } from "../../scripts/coach/catalogue-study/play";
import { replayLedgers } from "../../scripts/coach/catalogue-study/positionLuck";
import { studySchedule } from "../../scripts/coach/catalogue-study/schedule";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import { plannerCoach } from "../../src/simulation/ai/planner";
import { RosterName } from "../../src/types/Team";
import { GameEventNames } from "../../src/types/events";
import { fixtureValue } from "../../src/testing/fixtureValue";

const rosters: [RosterName, RosterName] = [RosterName.HUMAN, RosterName.ORC];

describe("luck ledger", () => {
  it("prices each roll from its own target before the dice land", () => {
    const game = createSimGame(7, rosters, 1, "sevens-lineup");
    const ledger = createLuckLedger(game);
    const [home, away] = [game.ctx.teams[0], game.ctx.teams[1]];
    const dodger = fixtureValue(home.players[0]).playerName;
    const victim = fixtureValue(away.players[0]).playerName;
    const bus = game.ctx.eventBus;
    const roll = { diceType: "1d6", value: 4, total: 4, description: "" };
    bus.emit(GameEventNames.DiceRoll, { ...roll, rollType: `Dodge (${dodger})`, context: { target: 3, modifier: -1 }, resultState: "success" });
    bus.emit(GameEventNames.DiceRoll, { ...roll, rollType: `Pass (Set Piece) (${dodger})`, context: { target: 2, modifier: 0 }, resultState: "failure" });
    bus.emit(GameEventNames.DiceRoll, { ...roll, rollType: "Block Roll", teamId: away.id, value: ["pow", "skull"] });
    bus.emit(GameEventNames.DiceRoll, { ...roll, rollType: `Armour Roll (${victim})`, teamId: away.id, total: 9 });
    bus.emit(GameEventNames.ArmorRolled, { playerId: "x", roll: 10, armor: 9, broken: true, rollType: `Armour Roll (${victim})` });
    bus.emit(GameEventNames.DiceRoll, { ...roll, rollType: `Injury Roll (${victim})`, teamId: away.id, total: 8 });

    expect(ledger.snapshot()).toEqual([
      { side: 0, roll: "Dodge", rolls: 1, chance: 0.5, successes: 1 },
      { side: 0, roll: "Pass", rolls: 1, chance: 5 / 6, successes: 0 },
      { side: 1, roll: "Block knock", rolls: 2, chance: 4 / 6, successes: 1 },
      { side: 1, roll: "Block skull", rolls: 2, chance: 2 / 6, successes: 1 },
      { side: 1, roll: "Block both down", rolls: 2, chance: 2 / 6, successes: 0 },
      { side: 1, roll: "Armour Roll", rolls: 1, chance: 10 / 36, successes: 1 },
      { side: 1, roll: "Injury 8+", rolls: 1, chance: 15 / 36, successes: 1 },
      { side: 1, roll: "Injury 10+", rolls: 1, chance: 6 / 36, successes: 0 },
    ]);
  });

  it("books every skill check, block die and armour roll of a real game to a team", async () => {
    const game = createSimGame(19, rosters, 1, "sevens-lineup");
    const seen = { checks: 0, blockDice: 0, armour: 0 };
    game.ctx.eventBus.on(GameEventNames.DiceRoll, (data) => {
      if (typeof data.context?.["target"] === "number") seen.checks++;
      else if (data.rollType === "Block Roll" && Array.isArray(data.value)) seen.blockDice += data.value.length;
      else if (/Armou?r/.test(data.rollType)) seen.armour++;
    });
    const ledger = createLuckLedger(game);
    await runMatch({ seed: 19, rosters, game, coaches: [plannerCoach, plannerCoach], inducements: false });
    const tallies = ledger.snapshot();
    const count = (select: (roll: string) => boolean) =>
      tallies.filter((t) => select(t.roll)).reduce((sum, t) => sum + t.rolls, 0);

    expect(seen.checks).toBeGreaterThan(20);
    expect(count((roll) => !roll.startsWith("Block") && !roll.startsWith("Injury") && !/Armou?r/.test(roll))).toBe(seen.checks);
    expect(count((roll) => roll === "Block knock")).toBe(seen.blockDice);
    expect(count((roll) => /Armou?r/.test(roll))).toBe(seen.armour);
  }, 60_000);

  it("replays a saved game into the ledger it recorded, and forcing dice leaves the replay intact", async () => {
    const out = mkdtempSync(path.join(tmpdir(), "bb7-luck-"));
    try {
      const job = fixtureValue(studySchedule().find((j) => j.cohort === "calibration"));
      const played = await playStudyGame(job, out);
      const replayed = await replayLedgers(path.join(out, "traces", `${job.id}.json.gz`), 6);
      const [home, away] = replayed.position ?? [];

      expect(replayed.luck).toEqual(played.luck);
      expect(fixtureValue(home).rolls).toBeGreaterThan(10);
      expect(fixtureValue(away).rolls).toBe(fixtureValue(home).rolls);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 120_000);
});
