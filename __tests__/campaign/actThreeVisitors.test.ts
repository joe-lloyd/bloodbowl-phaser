import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { actTwoSchema, type ActTwo } from "../../src/boundary/careerActTwo";
import { RosterName } from "../../src/types/Team";
import { choices } from "../../src/ui/career/act2/choices";
import { build, closed, dayLimit, treat } from "../../src/ui/career/act2/errands";
import { foundry } from "../../src/ui/career/act2/foundry";
import { works } from "../../src/ui/career/act2/ground";
import { promotionRound } from "../../src/ui/career/act2/league";
import { applyFixture } from "../../src/ui/career/act2/result";
import { clubPlayer } from "../utils/clubPlayer";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const squad = [2, 3, 4, 5, 6, 7, 8].map(number => clubPlayer(number));

function club(extra: Partial<ActTwo> = {}, finalScore = 0): ActTwo {
  const played = { opponent: "Gatekeepers", us: 1, them: 1, home: true };
  return { step: 0, at: "3:week:2", act: 3, annals: { two: { place: 3, fixtures: [{ opponent: "Lamplighters", us: finalScore, them: 0, home: true }] } },
    club: squad, lost: [], fixtures: [played], deck: { order: [], board: [], gone: [], kin: {} }, crowns: 20, rentPaid: 70, supporters: 40, flags: { tam: "signed" },
    ground: { towpath: 1 }, ...extra };
}

it("spends Work days and crowns on the Basin until there is nothing left to build", () => {
  const path = build(club(), "towpath");
  expect([path.days, path.crowns, path.ground]).toEqual([["Build"], 20, { towpath: 2 }]);
  const all = build(build(path, "roof"), "treatment");
  expect([all.days, all.crowns, all.ground]).toEqual([["Build", "Build", "Build"], 10, { towpath: 2, roof: "done", treatment: true }]);
  expect(works(all)).toEqual([]);
  expect(closed({ ...all, days: [] }, "Build")).toBe("Nothing to build.");
  expect(actTwoSchema.parse(all).ground).toEqual(all.ground);
});

it("roofs the stand without a day when the first crew started there, and halves the first job after winning the final", () => {
  const stand = choices.inspector.settle(club({ ground: { towpath: 0 } }, 1), 1, run);
  const roofed = build(stand, "roof");
  expect([roofed.days, roofed.crowns, roofed.ground?.roof]).toEqual([undefined, 17, "done"]);
  expect(works(roofed).map(({ id, crowns }) => [id, crowns])).toEqual([["towpath", 0], ["treatment", 4]]);
  expect(works(club()).map(({ crowns }) => crowns)).toEqual([0, 6, 4]);
  expect(build(club({ crowns: 5 }), "roof")).toMatchObject({ crowns: 5 });
});

it("takes two more crowns a home gate under the roof, and none away", () => {
  const score = { us: 0, them: 1, players: [] };
  const gate = (two: ActTwo, fixture: (typeof promotionRound)[keyof typeof promotionRound]) => applyFixture(two, fixture, score).lines?.find(l => l.text === "Gate")?.crowns;
  const roofed = club({ ground: { towpath: 2, roof: "done" } });
  expect([gate(club(), promotionRound.steps), gate(roofed, promotionRound.steps), gate(roofed, promotionRound.foundry)]).toEqual([12, 14, undefined]);
});

it("treats a second player for the same fee in the treatment room", () => {
  const hurt = [clubPlayer(2, { out: 1 }), clubPlayer(3, { out: 1 }), clubPlayer(4, { out: 2 })];
  const treated = [club({ club: hurt }), club({ club: hurt, ground: { towpath: 1, treatment: true } })].map(two => treat(two, "p2"));
  expect(treated.map(after => [after.crowns, after.club.map(p => p.out)])).toEqual([[17, [0, 1, 2]], [17, [0, 1, 1]]]);
});

function cross(crowns: number, pick: number) {
  return choices.ferry.settle(club({ crowns }), pick, run);
}

function daysIn(n: number, ferry: "fish" | "walk" | "paid") {
  return dayLimit(club({ flags: { ferry }, fixtures: Array.from({ length: n - 1 }, () => ({ opponent: "Riveters", us: 0, them: 0, home: false })) }));
}

it("charges each way across the water, and only offers what the club can pay for", () => {
  expect([0, 1, 2].map(pick => cross(20, pick)).map(two => [two.flags.ferry, two.crowns, two.supporters])).toEqual([["paid", 16, 42], ["fish", 20, 40], ["walk", 20, 40]]);
  expect([0, 1].map(pick => cross(3, pick).flags.ferry)).toEqual(["fish", "walk"]);
  expect([daysIn(3, "fish"), daysIn(4, "fish"), daysIn(3, "walk"), daysIn(4, "walk"), daysIn(3, "paid")]).toEqual([2, 3, 3, 2, 3]);
});

it("rehearses on the street with Thalen inside or the quickest player on the rebound", () => {
  const cast = [clubPlayer(3, { name: "Ash", cast: "ash" }), clubPlayer(5, { name: "Wick", cast: "wick" }), clubPlayer(8, { name: "Thalen", cast: "rook" })];
  const two = club({ club: cast });
  const drives = [0, 1].map(call => foundry.drive(run, two, call));
  expect(drives.map(drive => [drive.teams[0].players[0]?.playerName, drive.opening.state.gameType, drive.opening.state.weather])).toEqual([
    ["Thalen", "street-bowl", "Normal"], ["Wick", "street-bowl", "Normal"]]);
});
