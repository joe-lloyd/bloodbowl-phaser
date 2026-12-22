import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { storedCareer, type Career } from "../../src/boundary/career";
import type { ActTwo } from "../../src/boundary/careerActTwo";
import { RosterName } from "../../src/types/Team";
import { beginActFive } from "../../src/ui/career/act2/acts";
import { build, closed, dayLimit, host, trainees } from "../../src/ui/career/act2/errands";
import { works } from "../../src/ui/career/act2/ground";
import { returnGames } from "../../src/ui/career/act2/league";
import { idasBook } from "../../src/ui/career/act2/monday";
import { applyFixture } from "../../src/ui/career/act2/result";
import { firstName, secondName, theTin } from "../../src/ui/career/act2/returnGames";
import { comeBack, firstBack } from "../../src/ui/career/act2/rota";
import { stepTitle } from "../../src/ui/career/act2/script";
import { stories } from "../../src/ui/career/act2/stories";
import { expression } from "../../src/ui/career/hero";
import { me, personName } from "../../src/ui/career/story";
import { clubPlayer } from "../utils/clubPlayer";
import { drawn, lines, score, spell, winter } from "../utils/actFiveClub";
import { stepTitles } from "../utils/stepTitles";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const nights = (two: ActTwo) => two.club.filter(player => player.nights).map(player => player.number);

it("carries the night shift and the receipts into Act V", () => {
  const five = beginActFive(winter());
  expect(five).toMatchObject({ act: 5, fixtures: [], taken: ["roof", "boots"], annals: { four: { place: 3 } } });
  expect([nights(five), stepTitle(five)]).toEqual([[4, 5, 6, 7, 8], "Act V · Monday morning"]);
});

it("runs from Monday to the way out", () => {
  expect(stepTitles(beginActFive(winter()), 13)).toEqual(["Monday morning", "Ida’s book", "Who comes back first?", "Week 1", "Breakfast on the sand", "Fixture 1 · Salt Witches away on the beach", "The first name",
    "Week 2", "Fixture 2 · Riveters away in the street", "After the hooter", "Week 3", "Fixture 3 · Kiln Men at home", "The way out"]);
});

it("brings the night shift back over the first three fixtures", () => {
  const book = comeBack(spell("5:first"), ["p7", "p8"]);
  expect([firstBack(spell("5:first")), nights(book)]).toEqual([2, [4, 5, 6]]);
  expect(storedCareer.parse({ ...run, actTwo: book }).actTwo).toEqual(book);
  const afterSand = applyFixture(book, returnGames.sand, score(0, 1));
  const afterLane = applyFixture(afterSand, returnGames.lane, score(0, 1));
  expect([nights(afterSand), nights(afterLane)]).toEqual([[6], []]);
});

it("lets the worker called on Monday off the shift after a score", () => {
  const two = spell("5:monday");
  expect((["won", "lost"] as const).map(outcome => nights(stories.monday.settle(two, outcome, 1)))).toEqual([[4, 6, 7, 8], [4, 5, 6, 7, 8]]);
  expect(stories.monday.drive(run, two, 1).teams[0].players.map(player => player.number)).toEqual([5, 3, 2]);
});

it("calls only the night workers who are fit to play on Monday", () => {
  const club = [clubPlayer(3, { name: "Ash", cast: "ash" }), clubPlayer(4, { nights: true, out: 1 }), clubPlayer(5, { nights: true }), clubPlayer(6, { nights: true })];
  const two = spell("5:monday", { club });
  expect([0, 1].map(call => stories.monday.drive(run, two, call).teams[0].players[0]?.number)).toEqual([5, 6]);
});

it("gets a thing back for a day, for crowns, or for a win where it went", () => {
  const week = spell("5:week:1");
  const [fetched, sent] = [build(week, "fetch-roof"), build(week, "send-boots")];
  expect([[fetched.taken, fetched.crowns, fetched.days], [sent.taken, sent.crowns, sent.days]]).toEqual([[["boots"], 10, ["Build"]], [["roof"], 6, []]]);
  const won = applyFixture(week, returnGames.sand, score(2, 1));
  const again = applyFixture({ ...week, taken: ["boots"] }, returnGames.sand, score(2, 1));
  expect([won.taken, won.crowns, again.crowns, applyFixture(week, returnGames.sand, score(0, 1)).taken]).toEqual([["boots"], 18, 20, ["roof", "boots"]]);
  expect(works(week).map(({ id }) => id)).toEqual(["fetch-roof", "send-roof", "fetch-boots", "send-boots", "treatment"]);
});

it("keeps training shut without boots", () => {
  const week = spell("5:week:1");
  expect([closed(week, "Train"), closed({ ...week, taken: [] }, "Train"), trainees(week).length]).toEqual(["No boots to train in.", "", 2]);
});

it("saves the day with Dot’s fish for a club that kept the ball in the snow", () => {
  expect([dayLimit(spell("5:week:1")), dayLimit(spell("5:week:1", { flags: { boat: "free" } }))]).toEqual([2, 3]);
});

it("fetches visitors before an away game only, once a week", () => {
  const hosted = host(spell("5:week:1"));
  expect([hosted.supporters, hosted.days, closed(hosted, "Host")]).toEqual([45, ["Host"], "They’re coming."]);
  expect(closed(spell("5:week:3", { fixtures: [drawn, drawn] }), "Host")).toBe("Nobody to fetch.");
});

it("takes a tin at the free gate", () => {
  const club = spell("5:fixture:3", { taken: [] });
  expect(lines(applyFixture(club, returnGames.basin, score(0, 1)))).toEqual([["Winnings", 1], ["The tin, on the way out", 8]]);
});

it("has a name and a portrait for everybody who speaks", () => {
  const club = spell("5:monday");
  const scenes = [stories.monday.before(club), idasBook(club), stories.gulls.before(club), firstName, secondName, theTin];
  const actors = [...new Set(scenes.flatMap(scene => scene.words).map(({ speaker }) => speaker))].filter(actor => actor !== me).sort((a, b) => a - b);
  expect(actors.map(actor => personName(actor))).toEqual(["Nell", "The referee", "Alf · Kit man", "Ash",
    "Turvey", "Tam", "Ida Venn", "Lug Bell", "Dot Farthing", "Moss Pike", "Bess Nail", "Orra Fen"]);
  expect(actors.filter(actor => !existsSync("public" + expression(actor).src))).toEqual([]);
});
