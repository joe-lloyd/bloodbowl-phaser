import { expect, it } from "vitest";
import { storedCareer, type Career } from "../../src/boundary/career";
import type { ActTwo } from "../../src/boundary/careerActTwo";
import { RosterName } from "../../src/types/Team";
import { beginActThree } from "../../src/ui/career/act2/acts";
import { choices } from "../../src/ui/career/act2/choices";
import { basinFinal, lamplighters, leagueFixtures, promotionRound } from "../../src/ui/career/act2/league";
import { goalsGiven } from "../../src/ui/career/act2/partThree";
import { weekEnds } from "../../src/ui/career/act2/rentDay";
import { advance, nextStep, stepTitle, waysBack } from "../../src/ui/career/act2/script";
import { fixtureTeam } from "../../src/ui/career/act2/teams";
import { clubPlayer } from "../utils/clubPlayer";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const season = [...leagueFixtures, basinFinal].map(f => ({ opponent: f.club.name, us: 2, them: 0, home: f.home }));
const haddie = clubPlayer(11, { name: "Haddie Rusk", recruit: "haddie", out: 1, starts: [true] });

function champions(): ActTwo {
  const { eves: _none, ...club }: ActTwo = { step: 0, at: "act-two-over", club: [...[2, 3, 4, 5, 6, 7, 8].map(number => clubPlayer(number)), haddie], lost: [],
    fixtures: season, deck: { order: ["gill"], board: [], gone: [], kin: {} }, crowns: 9, rentPaid: 70, supporters: 44, flags: { tam: "signed", walter: "us", pip: "thrown" } };
  return { ...club, seized: true, eves: { "week:4": club } };
}

it("carries the club into Act III with its season on record and a clean sheet", () => {
  const three = beginActThree(run, champions());
  expect(three).toMatchObject({ act: 3, crowns: 9, supporters: 44, fixtures: [], days: [], lines: [], annals: { two: { place: 1, fixtures: season } } });
  expect([three.club, three.seized, waysBack(three), stepTitle(three)]).toEqual([champions().club, undefined, [], "Act III · The queue"]);
  expect(storedCareer.parse({ ...run, actTwo: three }).actTwo).toEqual(three);
});

it("ends a week without rent, and still pays a second job", () => {
  const week = { ...beginActThree(run, champions()), at: "3:week:1", days: ["Work", "Train", "Train"] as const };
  const after = weekEnds({ ...week, days: [...week.days] });
  expect([after.crowns, after.rentPaid, after.days, nextStep(after)?.title]).toEqual([11, 70, [], "Fixture 1 · Gatekeepers at home"]);
});

it("runs the opening from the queue to the inspector", () => {
  let two = beginActThree(run, champions());
  const titles = Array.from({ length: 13 }, () => {
    const title = nextStep(two)?.title;
    two = advance(two);
    return title;
  });
  expect(titles).toEqual(["The queue", "Week 1", "Fixture 1 · Gatekeepers at home", "Halfway down", "The inspector",
    "Week 2", "Foundry lane", "Fixture 2 · Riveters away in the street", "The last ferry", "Week 3", "Fixture 3 · Salt Witches away on the beach", "The old landing", "The second gate"]);
  expect([0, 1].map(pick => choices.inspector.settle(two, pick, run).flags.crew)).toEqual(["towpath", "stand"]);
});

it("keeps Walter and Pip’s goal to the matches they belong to", () => {
  const three = beginActThree(run, champions());
  const walters = [promotionRound.steps.club, lamplighters].map(rivals => fixtureTeam(run, three, rivals).players.filter(p => p.playerName === "Big Walter").length);
  expect(walters).toEqual([0, 1]);
  expect([goalsGiven(three, { round: 5 }), goalsGiven(champions(), { round: 5 })]).toEqual([0, 1]);
});
