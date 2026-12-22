import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import type { ActTwo, ClubPlayer } from "../../src/boundary/careerActTwo";
import { inducementCatalog } from "../../src/game/inducements/catalog";
import { emptyShirts } from "../../src/ui/career/act2/carryOver";
import { cardOf } from "../../src/ui/career/act2/deck";
import {
  closed, dayLimit, daysLeft, openBoard, signable, signAtBoard, train, trainees, treat, triedOut, visit, work,
} from "../../src/ui/career/act2/errands";
import { leagueFixtures } from "../../src/ui/career/act2/league";
import { rentDay, rentDue } from "../../src/ui/career/act2/rentDay";
import { applyFixture } from "../../src/ui/career/act2/result";
import { advance, nextStep, placed } from "../../src/ui/career/act2/script";
import { release } from "../../src/ui/career/act2/signing";
import { clubTeam } from "../../src/ui/career/act2/teams";
import { recruit } from "../../src/ui/career/squad";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const home = fixtureValue(leagueFixtures[0]);
const away = fixtureValue(leagueFixtures[1]);

const ash: ClubPlayer = { id: "cast:ash", name: "Ash", number: 3, roster: RosterName.ORC, position: "Orc Lineman", cast: "ash",
  spp: 0, advancements: 0, skills: [], promoted: false, out: 0 };
const brass: ClubPlayer = { ...ash, id: "cast:brass", name: "Brass", number: 2, cast: "brass", roster: RosterName.HUMAN, position: "Human Lineman" };

function signed(id: string, number: number, extra: Partial<ClubPlayer> = {}): ClubPlayer {
  const card = fixtureValue(cardOf(id));
  return { id: "recruit:" + id, name: card.name.join(" "), number, roster: card.roster, position: recruit(card.roster).positionName,
    recruit: id, spp: 0, advancements: 0, skills: [], promoted: false, out: 0, ...extra };
}

function week(round: number, club: ClubPlayer[], extra: Partial<ActTwo> = {}): ActTwo {
  const played = leagueFixtures.slice(0, round - 1).map(f => ({ opponent: f.club.name, us: 1, them: 1, home: f.home }));
  return { step: 0, at: "week:" + String(round), club, lost: [], deck: { order: [], board: ["corran", "gravy"], gone: [], kin: {} },
    crowns: 30, rentPaid: 0, supporters: 30, fixtures: played, flags: {}, ...extra };
}

const fixtureLines = new Set(["Winnings", "Gate", "Draw"]);

const draw = (players: { number: number; casualty?: "none" | "badly-hurt" | "miss-next-game" | "serious"; touchdowns?: number }[]) => ({
  us: 1, them: 1, players: players.map(p => ({ spp: 0, casualty: "none" as const, touchdowns: 0, ...p })),
});

it("spends three days on the right players, then pays Tallow on rent day and moves on to the fixture", () => {
  const start = week(1, [ash, signed("gravy", 11, { out: 2 })], { lines: [{ text: "Gate", crowns: 9, supporters: 0 }] });
  const spent = treat(work(train(start, "cast:ash")), "recruit:gravy");
  expect(spent.days).toEqual(["Train", "Work", "Treat"]);
  expect(spent.club.map(p => [p.name, p.spp, p.out])).toEqual([["Ash", 1, 0], ["Gravy Hask", 0, 1]]);
  expect([daysLeft(spent), closed(spent, "Work"), work(spent)]).toEqual([0, "No days left.", spent]);
  const { paid, next } = rentDay(spent);
  expect(paid).toBe(true);
  expect(next).toMatchObject({ days: [], crowns: 21, rentPaid: 10, supporters: 30 });
  expect(next.lines?.map(l => [l.text, l.crowns])).toEqual([["Work", 4], ["Treated Gravy Hask", -3], ["Rent to Tallow", -10]]);
  expect([nextStep(next)?.kind, nextStep(advance(next))?.kind]).toEqual(["scene", "fixture"]);
});

const shopped = (two: ActTwo) => (["sevens", "beach-bowl", "street-bowl"] as const).flatMap(ground =>
  inducementCatalog(clubTeam(run, two), ground).map(entry => entry.inducement));

it("seizes the re-roll for exactly one fixture, with none for sale, and takes three supporters when the club cannot pay", () => {
  const broke = train(train(train(week(1, [ash], { crowns: 9 }), "cast:ash"), "cast:ash"), "cast:ash");
  const { paid, next } = rentDay(broke);
  expect(paid).toBe(false);
  expect(next).toMatchObject({ crowns: 9, rentPaid: 0, supporters: 27, seized: true });
  expect(clubTeam(run, next).rerolls).toBe(0);
  const after = applyFixture(next, home, draw([{ number: 3 }]));
  expect([after.seized, clubTeam(run, after).rerolls]).toEqual([undefined, 1]);
  expect(shopped(next)).toContain("Blitzer's Best Kegs");
  expect(shopped(after).filter(item => !shopped(next).includes(item))).toEqual([
    "Extra Team Training", "Halfling Master Chef", "Halfling Master Chef", "Halfling Master Chef",
  ]);
});

it("puts a club saved before the weeks existed at the fixture its results have reached", () => {
  const { at: _unnamed, ...beforeSeventh } = week(7, [ash]);
  expect(nextStep(advance(advance(placed({ ...beforeSeventh, step: 14 }))))?.title).toContain("Fixture 7");
  const current = placed(week(7, [ash]));
  expect([nextStep(current)?.title, placed(current) === current]).toEqual(["Week 7", true]);
});

it("opens the board only on a Board day, charges a tryout a day and lets a friend’s word settle a grudge", () => {
  const corran = fixtureValue(cardOf("corran"));
  const start = week(1, [ash, brass]);
  expect(signable(start, corran)).toBe(false);
  const open = openBoard(start);
  expect([signable(open, corran), signable(open, fixtureValue(cardOf("gravy")))]).toEqual([false, true]);
  expect(triedOut(open, "gravy").days).toEqual(["Board", "Board"]);
  const vouched = visit(open, "ash", "corran");
  expect([vouched.deck.vouch, vouched.deck.seen, signable(vouched, corran)]).toEqual([{ card: "corran", by: "ash" }, ["corran"], true]);
  expect(signAtBoard(vouched, corran, run.origin).club.at(-1)).toMatchObject({ name: "Corran Vale", revealed: true, tie: "Vouched for by Ash." });
  expect(signable(openBoard(week(1, [ash])), corran)).toBe(true);
});

it("releases a recruit to the gone pile and keeps the cast", () => {
  const two = week(3, [ash, signed("gravy", 11)]);
  const left = release(two, "recruit:gravy");
  expect([left.club.map(p => p.name), left.lost, left.deck.gone]).toEqual([["Ash"], [{ name: "Gravy Hask", number: 11, cause: "left", fixture: 2 }], ["gravy"]]);
  expect(release(two, "cast:ash")).toBe(two);
  const heir = week(1, [ash, signed("gravy", 4)], { lost: [{ name: "Pip", number: 4, cause: "dead", fixture: 0 }] });
  expect(emptyShirts(release(heir, "recruit:gravy"))).toEqual([4]);
});

it.each([
  { name: "Local hero, fit at home", fixture: home, club: [signed("ketch", 11)], players: [{ number: 11 }], expected: [["Ketch Moller · Local hero", 0, 1]] },
  { name: "Local hero, away", fixture: away, club: [signed("ketch", 11)], players: [{ number: 11 }], expected: [] },
  { name: "Local hero, injured", fixture: home, club: [signed("ketch", 11, { out: 1 })], players: [], expected: [] },
  { name: "Crowd-pleaser, two touchdowns", fixture: away, club: [signed("mull", 11)], players: [{ number: 11, touchdowns: 2 }],
    expected: [["Mull Graddock · Crowd-pleaser", 0, 4]] },
  { name: "Crowd-pleaser, no touchdown", fixture: away, club: [signed("mull", 11)], players: [{ number: 11 }], expected: [] },
])("$name", ({ fixture, club, players, expected }) => {
  const after = applyFixture(week(1, club), fixture, draw(players));
  expect(after.lines?.filter(l => !fixtureLines.has(l.text)).map(l => [l.text, l.crowns, l.supporters])).toEqual(expected);
});

it.each([
  ["Glass bones lasts one fixture longer", [signed("oxa", 11), signed("mull", 12), signed("gravy", 13)], [2, 2, 1]],
  ["Stitcher sends the others back a fixture sooner", [signed("ebb", 11), signed("ketch", 12), signed("mull", 13)], [1, 1, 0]],
  ["Neither", [signed("ketch", 11), signed("mull", 12), signed("rattle", 13)], [1, 2, 0]],
] as const)("%s", (_, club, out) => {
  const hurt = draw([{ number: 11, casualty: "miss-next-game" }, { number: 12, casualty: "serious" }, { number: 13, casualty: "badly-hurt" }]);
  expect(applyFixture(week(1, [...club]), away, hurt).club.map(p => p.out)).toEqual(out);
});

it("gives Quick study a point on every Train day while fit, and never trains a second job", () => {
  const club = [ash, signed("rattle", 11), signed("bess", 12)];
  expect(trainees(week(1, club)).map(p => p.name)).toEqual(["Ash", "Rattle Gash"]);
  expect(train(week(1, club), "cast:ash").club.map(p => p.spp)).toEqual([1, 1, 0]);
  expect(train(week(1, club), "recruit:bess").days).toBeUndefined();
  const resting = [ash, signed("rattle", 11, { out: 1 })];
  expect(train(week(1, resting), "cast:ash").club.map(p => p.spp)).toEqual([1, 0]);
});

it.each([
  { name: "Second job", round: 1, id: "bess", days: 3, expected: [["Bess Harrow · Second job", 2]], rent: 10 },
  { name: "Gambler in the third week", round: 3, id: "wort", days: 3, expected: [["Wort Galley · Gambler", -2]], rent: 10 },
  { name: "Gambler in the second week", round: 2, id: "wort", days: 3, expected: [], rent: 10 },
  { name: "Homesick in the fourth week", round: 4, id: "gill", days: 2, expected: [], rent: 10 },
  { name: "Loose lips in the fourth week", round: 4, id: "tuck", days: 3, expected: [["Nobody’s sure why", -1]], rent: 11 },
  { name: "Loose lips in the third week", round: 3, id: "tuck", days: 3, expected: [], rent: 10 },
])("$name", ({ round, id, days, expected, rent }) => {
  const two = week(round, [ash, signed(id, 11)]);
  const lines = rentDay(two).next.lines?.filter(l => l.text !== "Rent to Tallow").map(l => [l.text, l.crowns]);
  expect([dayLimit(two), rentDue(two), lines]).toEqual([days, rent, expected]);
});
