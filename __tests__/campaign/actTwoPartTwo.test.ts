import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { actTwoSchema, type ActTwo, type ClubPlayer } from "../../src/boundary/careerActTwo";
import { ballOf } from "../../src/game/rules/balls";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";
import { sponsored } from "../../src/ui/career/act2/calendar";
import { basin } from "../../src/ui/career/act2/basin";
import { leagueFixtures } from "../../src/ui/career/act2/league";
import { offered, settleOffer, stays } from "../../src/ui/career/act2/offers";
import { answerScene } from "../../src/ui/career/act2/offerScenes";
import { applyFixture } from "../../src/ui/career/act2/result";
import { nextStep } from "../../src/ui/career/act2/script";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };

function player(number: number, extra: Partial<ClubPlayer> = {}): ClubPlayer {
  return { id: "p" + String(number), name: "Player " + String(number), number, roster: RosterName.HUMAN, position: "Human Lineman",
    spp: 0, advancements: 0, skills: [], promoted: false, out: 0, ...extra };
}

const brass = player(2, { name: "Brass", cast: "brass" });
const ash = player(3, { name: "Ash", cast: "ash", roster: RosterName.ORC, position: "Orc Lineman" });
const wick = player(5, { name: "Wick", cast: "wick", roster: RosterName.SKAVEN, position: "Skaven Lineman" });
const card = (number: number, recruit: string, extra: Partial<ClubPlayer> = {}) => player(number, { recruit, ...extra });

function club(players: ClubPlayer[]): ActTwo {
  return { step: 0, at: "brass-offer", club: players, lost: [], deck: { order: [], board: [], gone: [], kin: {} }, crowns: 30, rentPaid: 10, supporters: 30, flags: { tam: "signed" } };
}

const benched = { starts: [false, false, true] };

it.each([
  ["a starter who is asked", player(2, { starts: [true, true] }), [true, false]],
  ["one benched as often as played", player(2, { starts: [false, true] }), [true, false]],
  ["a player mostly on the bench", player(2, benched), [false, false]],
  ["a player who has not been fit yet", brass, [true, false]],
  ["a price met in the last two", card(11, "sable", { starts: [false, true, true] }), [true, false]],
  ["a price with only one match played", card(11, "sable", { starts: [true] }), [false, false]],
  ["a price missed once", card(11, "sable", { starts: [true, true, false] }), [false, false]],
  ["a loyal player on the bench", card(11, "oxa", benched), [true, true]],
])("decides whether %s stays when asked to, and when told to go", (_, member, staying) => {
  expect([stays(member, true), stays(member, false)]).toEqual(staying);
});

it("loses a poached player for good and remembers what Brass did", () => {
  const two = club([brass, ash, card(11, "gravy")]);
  const gone = settleOffer(two, brass, false);
  expect([gone.club.map(p => p.name), gone.lost, gone.flags.brass]).toEqual([
    ["Ash", "Player 11"], [{ name: "Brass", number: 2, cause: "poached", fixture: 0 }], "left"]);
  expect(settleOffer(gone, card(11, "gravy"), false).deck.gone).toEqual([]);
  expect(settleOffer(two, brass, true)).toEqual({ ...two, flags: { tam: "signed", brass: "stayed" } });
});

it("offers to Brass, then to a recruit with a price, then to the one with most SPP", () => {
  const recruits = [card(11, "gravy", { spp: 2 }), card(12, "mull", { spp: 9 }), card(13, "corran")];
  expect(offered(club([ash, brass, ...recruits]), "brass")?.number).toBe(2);
  expect(offered(club([ash, brass, ...recruits]), "recruit")?.number).toBe(13);
  expect(offered(club([ash, ...recruits.slice(0, 2)]), "brass")?.number).toBe(12);
  expect(offered(club([ash, brass]), "recruit")).toBeUndefined();
  expect(answerScene(card(13, "corran", { starts: [true, false] }), true).words.map(beat => beat.text)).toContain(
    "Two matches in a row, that one needed. Always did have a price.");
});

const fixture = fixtureValue(leagueFixtures[1]);
const report = (played: number[]) => ({ us: 0, them: 1, players: [2, 3, 5, 11].map(number =>
  ({ number, spp: 0, casualty: "none" as const, touchdowns: 0, played: played.includes(number) })) });

it("keeps the last three fixtures a fit player could start, and none for a match nobody took the field in", () => {
  let two = club([brass, { ...ash, out: 1 }, wick]);
  for (const played of [[2, 5], [2, 3], [5], [2, 3]]) two = applyFixture(two, fixture, report(played));
  expect(two.club.map(p => p.starts)).toEqual([[true, false, true], [true, false, true], [false, true, false]]);
  expect(applyFixture(two, fixture, report([])).club.map(p => p.starts)).toEqual(two.club.map(p => p.starts));
  expect(actTwoSchema.parse(two).club[0]?.starts).toEqual([true, false, true]);
});

it("loses a Glory hound after two fixtures in a row on the bench", () => {
  const benched = applyFixture(club([ash, card(11, "quill")]), fixture, report([3]));
  expect(benched.club).toHaveLength(2);
  const gone = applyFixture(benched, fixture, report([3]));
  expect([gone.club.map(p => p.name), gone.lost.at(-1)?.cause, gone.deck.gone, gone.lines?.at(-1)]).toEqual([
    ["Ash"], "left", ["quill"], { text: "Player 11 left · Wanted to play", crowns: 0, supporters: -1 }]);
});

it("sends Ash or the quickest player at the Wake with three others", () => {
  const two = club([brass, ash, wick, player(11), player(12)]);
  expect(basin.before(two).words.at(-1)?.replies?.map(reply => reply.label)).toEqual(["Ash has it.", "Wick has it."]);
  const { teams, opening } = basin.drive(run, two, 1);
  expect([teams[0].players.map(p => p.playerName), teams[1].players.map(p => p.artRoster)]).toEqual([
    ["Wick", "Ash", "Brass", "Player 11"], Array.from({ length: 4 }, () => RosterName.SHAMBLING_UNDEAD)]);
  expect(teams[0].players.findIndex(p => ballOf(opening.state, p) !== undefined)).toBe(0);
});

it("pays the club for Ida’s name on the shirts once", () => {
  expect(nextStep({ ...club([ash]), at: "ida" })).toMatchObject({ kind: "scene", title: "Ida’s shirts" });
  expect(sponsored(club([ash]))).toMatchObject({ crowns: 35, supporters: 33 });
});
