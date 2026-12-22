import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { storedCareer, type Career } from "../../src/boundary/career";
import { RosterName } from "../../src/types/Team";
import { beginSeason } from "../../src/ui/career/act2/acts";
import { closed, dayLimit } from "../../src/ui/career/act2/errands";
import { shieldFinal } from "../../src/ui/career/act2/league";
import { closeWeek, wagesShort, weekEnds } from "../../src/ui/career/act2/rentDay";
import { applyFixture } from "../../src/ui/career/act2/result";
import { payWages } from "../../src/ui/career/act2/rota";
import { nextStep, stepTitle } from "../../src/ui/career/act2/script";
import { fullTime, seventhName, spring, teamSheet } from "../../src/ui/career/act2/seventhName";
import { opponentTeam } from "../../src/ui/career/act2/teams";
import { expression } from "../../src/ui/career/hero";
import { me, personName } from "../../src/ui/career/story";
import { clubPlayer } from "../utils/clubPlayer";
import { drawn, lines, score, spell } from "../utils/actFiveClub";
import { stepTitles } from "../utils/stepTitles";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };

it("runs from the seventh name to the last page", () => {
  expect(stepTitles(spell("5:seventh"), 7)).toEqual(["The seventh name", "Week 4", "The last team sheet", "The final · Lamplighters at the Basin", "Full time", "The spring trial", "The last page"]);
});

it("charges the last week for what is still out, and has it all back by the final", () => {
  const last = spell("5:week:4", { fixtures: [drawn, drawn, drawn] });
  expect([dayLimit(last), dayLimit({ ...last, taken: [] }), weekEnds(last).taken]).toEqual([1, 3, undefined]);
});

it("takes a full gate at the final", () => {
  expect(lines(applyFixture(spell("5:final", { taken: [] }), shieldFinal, score(1, 0)))).toEqual([["Winnings", 7], ["Gate", 14], ["Home win", 0]]);
});

it("makes Venn play in a side of seven with no stars", () => {
  const side = opponentTeam(shieldFinal, spell("5:final"));
  expect(side.players.map(player => player.playerName).filter(name => ["Sid Noon", "Coach Venn"].includes(name))).toEqual(["Sid Noon", "Coach Venn"]);
  expect([side.players.length, side.players.filter(player => player.playerKind === "star").length, side.players.at(-1)?.positionName, side.players.at(-1)?.skills]).toEqual([7, 0, "Human Lineman", []]);
});

it("plays season after season once the story is over", () => {
  const first = beginSeason(spell("act-five-over", { fixtures: [{ opponent: "Lamplighters", us: 2, them: 1, home: true }] }));
  const second = beginSeason({ ...first, at: "6:over", fixtures: [{ opponent: "Riveters", us: 3, them: 0, home: true }] });
  expect([first, second].map(two => [stepTitle(two), two.fixtures, two.annals?.five?.fixtures[0]?.opponent])).toEqual([["Season 1 · Week 1", [], "Lamplighters"], ["Season 2 · Week 1", [], "Lamplighters"]]);
  expect(nextStep({ ...second, at: "6:fixture:8" })?.title).toBe("Fixture 8 · Lamplighters at home");
  expect(storedCareer.parse({ ...run, actTwo: second }).actTwo).toEqual(second);
});

it("pays the squad every week of an open season, and says when it cannot", () => {
  const week = { act: 6, taken: [], club: [2, 4, 5].map(number => clubPlayer(number)) } as const;
  const club = (crowns: number) => spell("6:week:1", { ...week, taken: [], club: [...week.club], crowns });
  expect([9, 8].map(crowns => wagesShort(club(crowns)))).toEqual([false, true]);
  const paid = weekEnds(club(20));
  expect([paid.crowns, lines(paid), nextStep(paid)?.title]).toEqual([11, [["Wages · 3 players", -9]], "Fixture 1 · Salt Witches at home"]);
});

it("sends the unpaid to the night shift until the next pay day", () => {
  const club = spell("6:week:1", { act: 6, taken: [], club: [2, 4, 5].map(number => clubPlayer(number)), crowns: 7 });
  const short = closeWeek(payWages(club, ["p2", "p4"]));
  const nights = [short, weekEnds({ ...short, at: "6:week:2", crowns: 30 })].map(two => two.club.filter(player => player.nights).map(player => player.number));
  expect([short.crowns, nights]).toEqual([1, [[5], []]]);
  expect(closed({ ...short, at: "6:week:2" }, "Visit")).toBe("Nobody to visit.");
});

it("still opens the save of a club that has played for years", () => {
  const lost = Array.from({ length: 49 }, (_, i) => ({ name: "Recruit " + String(i), number: 12, cause: "left" as const, fixture: 1 }));
  const after = applyFixture(spell("6:fixture:1", { act: 6, supporters: 600, lost, taken: [] }), { ...shieldFinal, round: 1 }, score(1, 0));
  expect(lines(after)).toContainEqual(["Gate", 126]);
  expect(storedCareer.parse({ ...run, actTwo: after }).actTwo).toEqual(after);
});

it("has a name and a portrait for everybody at the end", () => {
  const club = spell("5:seventh", { flags: { brass: "left" } });
  const words = [seventhName(club), teamSheet.ask(club, run), fullTime, spring].flatMap(scene => scene.words);
  const actors = [...new Set(words.map(({ speaker }) => speaker))].filter(actor => actor !== me).sort((a, b) => a - b);
  expect(actors.map(actor => personName(actor))).toEqual(["Coach Venn", "Kit Venn", "Big Walter", "The referee", "Alf · Kit man", "Minn", "Ash",
    "Tallow", "Tam", "Ida Venn", "Mercy Scrip", "Bess Nail", "Sid Noon", "Coach Venn"]);
  expect(actors.filter(actor => !existsSync("public" + expression(actor).src))).toEqual([]);
});
