import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { actTwoSchema, type ActTwo } from "../../src/boundary/careerActTwo";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";
import { bids, bought, outbids } from "../../src/ui/career/act2/bids";
import { basinFinal, leagueFixtures, standings } from "../../src/ui/career/act2/league";
import { atTheGate, auction, walterSigns } from "../../src/ui/career/act2/partFour";
import { advance, auctionAhead, goBack, nextStep, waysBack } from "../../src/ui/career/act2/script";
import { fixtureTeam, opponentTeam } from "../../src/ui/career/act2/teams";
import { clubPlayer } from "../utils/clubPlayer";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const season = leagueFixtures.map(f => ({ opponent: f.club.name, us: 1, them: 0, home: f.home }));

function club(extra: Partial<ActTwo> = {}): ActTwo {
  return { step: 0, at: "lock-day", club: [2, 3, 4, 5, 6, 7, 8].map(number => clubPlayer(number)), lost: [], fixtures: season,
    deck: { order: [], board: [], gone: [], kin: {} }, crowns: 45, rentPaid: 70, supporters: 40, flags: { tam: "signed", post: "paid" }, ...extra };
}

it.each([
  ["a higher bid", club(), [85, 80], "Sold, to Low Ward."],
  ["a tie", club({ crowns: 40 }), [80, 80], "Sold, to Low Ward."],
  ["a crown short", club({ crowns: 39 }), [79, 80], "Sold, to Coach Venn."],
  ["Kit’s signing making Venn careless", club({ crowns: 35, flags: { kit: "signed" } }), [75, 75], "Sold, to Low Ward."],
] as const)("settles the auction on %s", (...[, two, [ours, theirs], hammer]) => {
  expect(bids(two)).toEqual({ ours, theirs });
  expect(outbids(two)).toBe(ours >= theirs);
  expect(auction(two).words.at(-4)?.text).toContain(hammer);
});

it("pays one crown over Venn’s bid, supporters’ coins first", () => {
  expect([club(), club({ crowns: 40 }), club({ supporters: 90 })].map(two => bought(two).crowns)).toEqual([4, 0, 45]);
});

it("shows the bids from the Basin until Lock Day", () => {
  expect(["basin", "week:2", "one-more", "lock-day", "walter"].map(at => auctionAhead(club({ at })))).toEqual([false, true, true, true, false]);
});

it("keeps the club as it was at the start of weeks one, four and seven, and goes back to any of them", () => {
  const first = advance(club({ at: "landlord", crowns: 20 }));
  const fourth = advance({ ...first, at: "halfway", crowns: 11 });
  const seventh = advance({ ...fourth, at: "one-more", crowns: 22 });
  const beaten = actTwoSchema.parse({ ...seventh, at: "lock-day", crowns: 3, days: [] });
  expect(waysBack(beaten).map(step => step.title)).toEqual(["Week 7", "Week 4", "Week 1"]);
  const again = goBack(beaten, "week:4");
  expect([nextStep(again)?.title, again.crowns, waysBack(again).length]).toEqual(["Week 4", 11, 3]);
  expect([nextStep(goBack(beaten, "week:7"))?.title, goBack(beaten, "week:7").crowns]).toEqual(["Week 7", 22]);
  expect([nextStep(goBack(beaten, "week:1"))?.title, goBack(beaten, "week:1").crowns]).toEqual(["Week 1", 20]);
  expect(waysBack(club())).toEqual([]);
});

it("runs from the auction to the record page", () => {
  const steps = ["lock-day", "walter", "final", "gate"].map(at => nextStep(advance(club({ at })))?.title);
  expect(steps).toEqual(["Walter’s table", "The Basin final · Lamplighters", "The gate", "Season record"]);
});

it.each([["paid", "us", [1, 0]], ["returned", "them", [0, 1]]] as const)("puts Walter on one side only when his post was %s", (post, side, walters) => {
  const two = walterSigns(club({ flags: { post } }));
  expect(two.flags.walter).toBe(side);
  const teams = [fixtureTeam(run, two, basinFinal.club), opponentTeam(basinFinal, two)];
  expect(teams.map(team => team.players.filter(p => p.playerName === "Big Walter").length)).toEqual(walters);
  expect(teams.map(team => new Set(team.players.map(p => p.number)).size)).toEqual(teams.map(team => team.players.length));
});

it("leaves the final out of the league table and in what people say", () => {
  const final = { opponent: "Lamplighters", us: 0, them: 3, home: true };
  const two = club({ fixtures: [...season, final] });
  expect(standings(run, two)).toEqual(standings(run, club()));
  expect(fixtureValue(atTheGate(two).words[0]).text).toContain("You lost on it.");
});
