import { describe, expect, it } from "vitest";
import { careerSchema, type Career, type Result } from "../../src/boundary/career";
import { ballOf } from "../../src/game/rules/balls";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { finish, prepareDrive, prepareOuting, type Drive } from "../../src/ui/career/drives";
import { fatal, playerLabel, rewind, spend, unavailable, weekOf, type Stop } from "../../src/ui/career/week";

const trial: Result = { side: "us", number: 2, choice: 0, scorer: "Kit Venn", turns: 2, dead: [], hurt: [] };
const fresh = (): Career => ({
  club: "Rags", name: "Renn", talent: "Block", origin: "Orc", crew: RosterName.ELVEN_UNION,
  week: { days: [] }, results: [trial],
});
const { INJURED, DEAD } = PlayerStatus;
let last: Drive;
const shirts = (drive: Drive) => drive.teams[0].players.map(p => p.number);
const carrier = (drive: Drive) => drive.teams.flatMap(t => t.players).find(p => ballOf(drive.opening.state, p) !== undefined)?.playerName;

function go(run: Career, stop: Stop, fate: Partial<Record<number, PlayerStatus>> & { choice?: number } = {}): Career {
  last = prepareOuting(run, stop, fate.choice ?? 0);
  const players = last.teams[0].players;
  for (const p of players) p.status = fate[p.number] ?? p.status;
  return { ...spend(run, stop), results: [...run.results, finish(last, last.opening.state)] };
}

describe("Seven by Sunday", () => {
  it.each([["Pip", "Wick", ["Wick", 4, 5]], ["Wick", "Pip", [undefined, 5, 4]]] as const)("signs %s and %s in either order before Nell and Brass", (a, b, [player, first, second]) => {
    let run = fresh();
    expect(unavailable(weekOf(run), "Nell")).toBe("Sign Pip and Wick first.");
    expect(unavailable(weekOf(run), "Brass")).toBe("Nell has the gate key.");
    run = go(run, a);
    expect(last.teams.map(t => t.players.length)).toEqual([4, 4]);
    expect(last.teams[0].rerolls).toBe(1);
    expect(unavailable(weekOf(run), a)).toBe("Already signed.");
    expect(unavailable(weekOf(run), "Nell")).toBe("Sign Pip and Wick first.");
    run = go(run, b);
    expect(last.teams[0].rerolls).toBe(0);
    expect(carrier(last)).toBe(player);
    run = go(run, "Nell");
    expect(last.teams[1].players[0]?.playerName).toBe("Big Walter");
    run = go(run, "Brass");
    expect(carrier(last)).toBe("Brass");
    expect(weekOf(run).signed).toEqual([1, 3, 6, first, second, 7, 2]);
  });

  it("benches the hurt for the next two days unless the infirmary clears them", () => {
    let run = go(fresh(), "Pip", { 3: INJURED });
    expect(last.teams[0].players.map(p => p.playerName)).toEqual(["Renn", "Ash", "Minn", "Pip"]);
    let w = weekOf(run);
    expect([w.day, [...w.injured], w.fit, w.needed, w.spare]).toEqual([1, [[3, 3]], [1, 6, 4], 3, 2]);
    const treated = weekOf(spend(run, "Treatment"));
    expect([treated.day, treated.injured.size, treated.fit, treated.spare]).toEqual([2, 0, [1, 3, 6, 4], 1]);
    run = go(run, "Wick");
    expect(shirts(last)).toEqual([1, 6, 4, 5]);
    expect(unavailable(weekOf(run), "Treatment")).toBe("");
    run = spend(run, "Training");
    w = weekOf(run);
    expect([w.day, w.drills, w.fit, unavailable(w, "Treatment")]).toEqual([3, 1, [1, 3, 6, 4, 5], "Everyone is fit."]);
    expect(rewind(run)).toEqual({ ...run, week: { days: ["Pip", "Wick"] } });
  });

  it("ends the run when a founder dies, rewinds the outing, and lets a local fill a guest's shirt", () => {
    const dead = (number: number): Career => ({ ...fresh(), results: [{ ...trial, dead: [{ number, name: "x" }] }] });
    expect(fatal(dead(1))).toEqual({ number: 1, name: "x" });
    expect(fatal(dead(2))).toBeUndefined();
    expect(rewind(dead(1)).results).toEqual([]);
    const killed = go(fresh(), "Pip", { 3: DEAD });
    expect(fatal(killed)).toEqual({ number: 3, name: "Ash" });
    expect(rewind(killed)).toEqual(fresh());
    let run = go(fresh(), "Pip", { 4: DEAD });
    expect(fatal(run)).toBeUndefined();
    let w = weekOf(run);
    expect([[...w.missing], w.needed, w.fit, unavailable(w, "Recruit")]).toEqual([[4], 4, [1, 3, 6], ""]);
    run = spend(run, "Recruit");
    w = weekOf(run);
    expect([w.missing.size, w.needed, w.fit, playerLabel(w, 4)]).toEqual([0, 3, [1, 3, 6, 4], "Local 4"]);
    go(run, "Wick");
    expect(last.teams[0].players.map(p => p.playerName)).toEqual(["Renn", "Ash", "Minn", "Local 4", "Wick"]);
  });

  it("saves the week, plays both Sunday drives and hands the whistle over", () => {
    let run = fresh();
    for (const stop of ["Pip", "Wick", "Nell", "Brass"] as const) run = go(run, stop);
    expect(unavailable(weekOf(run), "Crown")).toBe("Sunday · Bring seven fit players.");
    run = careerSchema.parse(structuredClone(spend(spend(run, "Training"), "Training")));
    expect(run.week?.days).toEqual(["Pip", "Wick", "Nell", "Brass", "Training", "Training"]);
    const w = weekOf(run);
    expect([w.fit, unavailable(w, "Crown"), unavailable(w, "Training")]).toEqual([[1, 3, 6, 4, 5, 7, 2], "", "Registration has closed."]);
    run = go(run, "Crown", { 6: INJURED });
    expect([last.index, last.teams[0].players.length, last.teams[1].players.length, last.teams[0].rerolls]).toEqual([5, 7, 7, 2]);
    expect(run.week?.days).toHaveLength(6);
    run.results[5] = { ...trial, ...run.results[5], side: "them" };
    run = go(run, "Crown", { choice: 1 });
    const { state } = last.opening;
    expect(shirts(last)).toEqual([1, 3, 4, 5, 7, 2]);
    expect([last.teams[0].rerolls, carrier(last), state.score[last.teams[1].id], state.turn.isHalf2]).toEqual([3, "Ash", 1, true]);
    expect([run.results.length, fatal(run)]).toEqual([7, undefined]);
    expect(prepareDrive(run, 0).teams[0].players.map(p => p.playerName)).toEqual(["Ash", "Brass", "Thalen", "Pip", "Wick", "Minn", "Nell"]);
    run.results[6] = { ...trial, hurt: [3] };
    expect(prepareDrive(run, 0).teams[0].players.slice(0, 3).map(p => p.playerName)).toEqual(["Stand-in 1", "Brass", "Thalen"]);
    run.results[6] = { ...trial, hurt: [1] };
    expect(prepareDrive(run, 0).teams[0].players[0]?.playerName).toBe("Ash");
  });

  it("keeps old saves on the original route and refuses an eight-day week", () => {
    const { week: _, ...old } = fresh();
    const legacy = careerSchema.parse(old);
    expect([legacy.week, fatal(legacy), spend(legacy, "Pip")]).toEqual([undefined, undefined, legacy]);
    expect(prepareDrive(legacy, 0).teams[0].players[1]?.playerName).toBe("Bell");
    expect(careerSchema.safeParse({ ...fresh(), week: { days: Array.from({ length: 7 }, () => "Training") } }).success).toBe(false);
  });
});
