import { expect, it } from "vitest";
import type { Career, Result } from "../../src/boundary/career";
import { actTwoSchema, type ActTwo } from "../../src/boundary/careerActTwo";
import { clubPlayer } from "../utils/clubPlayer";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";
import { choices } from "../../src/ui/career/act2/choices";
import { informant } from "../../src/ui/career/act2/informant";
import { leagueFixtures } from "../../src/ui/career/act2/league";
import { settleOffer } from "../../src/ui/career/act2/offers";
import { foundOut, goalsGiven, underTheLamps } from "../../src/ui/career/act2/partThree";
import { applyFixture } from "../../src/ui/career/act2/result";
import { standIns } from "../../src/ui/career/act2/standIns";
import { fixtureTeam, opponentTeam } from "../../src/ui/career/act2/teams";

const trial = (number: number): Result => ({ side: "us", scorer: "", number, turns: 2, choice: 0, dead: [], hurt: [] });
const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [trial(1)] };

const pip = clubPlayer(4, { name: "Pip", cast: "pip", roster: RosterName.GOBLIN, position: "Goblin Lineman" });
const played = (rounds: number) => leagueFixtures.slice(0, rounds).map(f => ({ opponent: f.club.name, us: 1, them: 1, home: f.home }));

function club(extra: Partial<ActTwo> = {}): ActTwo {
  return { step: 0, at: "pip-debt", club: [pip, ...[2, 3, 5, 6, 7, 8].map(number => clubPlayer(number))], lost: [],
    deck: { order: [], board: [], gone: [], kin: {} }, crowns: 20, rentPaid: 40, supporters: 30, flags: { tam: "signed" }, ...extra };
}

const names = (two: ActTwo) => fixtureTeam(run, two).players.map(p => p.playerName);

it.each([
  ["Walter’s post, paid", "post", club(), 0, { crowns: 17, flags: { post: "paid" } }],
  ["Walter’s post, sent back", "post", club(), 1, { crowns: 20, flags: { post: "returned" } }],
  ["Walter’s post, with an empty tin", "post", club({ crowns: 2 }), 0, { crowns: 2, flags: { post: "returned" } }],
  ["Pip’s debt, paid", "debt", club(), 0, { crowns: 8, flags: { pip: "paid" } }],
  ["Pip’s debt, thrown", "debt", club(), 1, { crowns: 20, flags: { pip: "thrown" } }],
  ["Pip’s debt, with too little to pay it", "debt", club({ crowns: 11 }), 0, { crowns: 11, flags: { pip: "thrown" } }],
  ["Pip’s debt, with Pip dead", "debt", club({ club: [clubPlayer(2)] }), 0, { crowns: 20, flags: {} }],
  ["Kit, signed", "kit", club(), 0, { supporters: 27, flags: { kit: "signed" } }],
  ["Kit, sent home", "kit", club(), 1, { supporters: 30, flags: { kit: "sent" } }],
] as const)("settles %s", (...[, key, two, pick, after]) => {
  expect(choices[key].settle(two, pick, run)).toMatchObject(after);
});

it("signs Kit in shirt ten, and the ward minds less if he owed the coach", () => {
  expect(choices.kit.settle(club(), 0, run).club.at(-1)).toMatchObject({ name: "Kit", number: 10, cast: "kit", position: "Human Lineman" });
  expect(choices.kit.settle(club(), 0, { ...run, results: [trial(2)] }).supporters).toBe(29);
});

it("starts only the fifth fixture a goal down after a throw, and loses supporters when it comes out", () => {
  const thrown = club({ flags: { pip: "thrown" } });
  expect(leagueFixtures.map(fixture => goalsGiven(thrown, fixture))).toEqual([0, 0, 0, 0, 1, 0, 0]);
  expect(goalsGiven(club({ flags: { pip: "paid" } }), { round: 5 })).toBe(0);
  expect([foundOut(thrown).supporters, foundOut(club()).supporters]).toEqual([24, 30]);
});

it("puts a poached player in the Lamplighters with their skills, and nowhere else", () => {
  const brass = clubPlayer(2, { name: "Brass", cast: "brass", skills: ["Block"], advancements: 1 });
  const two = actTwoSchema.parse(settleOffer(club({ club: [brass, pip] }), brass, false));
  const [riveters, lamplighters] = [fixtureValue(leagueFixtures[5]), fixtureValue(leagueFixtures[3])].map(fixture => opponentTeam(fixture, two));
  const signed = lamplighters?.players.map(p => p.playerName);
  expect(signed).toEqual(expect.arrayContaining(["Big Walter", "Brass"]));
  expect(new Set(lamplighters?.players.map(p => p.number)).size).toBe(signed?.length);
  expect(lamplighters?.players.at(-1)?.skills.map(skill => skill.type)).toContain("Block");
  expect(riveters?.players.map(p => p.playerName)).not.toContain("Brass");
  expect(underTheLamps(two).words.map(beat => beat.text)).toContain("You’ll know Brass. The colours suit.");
  const unkept = underTheLamps({ ...two, lost: [{ name: "Brass", number: 2, cause: "poached", fixture: 2 }] });
  expect(unkept.words.map(beat => beat.text).join(" ")).not.toContain("Brass");
});

it("keeps a Superstitious player out every third week, with a stand-in, and holds it against nobody", () => {
  const tuck = clubPlayer(11, { name: "Little Tuck", recruit: "tuck", starts: [true] });
  const squad = [tuck, ...[2, 3, 4, 5, 6, 7].map(number => clubPlayer(number))];
  const [calm, omen] = [1, 2].map(rounds => club({ club: squad, fixtures: played(rounds) }));
  expect([names(fixtureValue(calm)).includes("Little Tuck"), standIns(fixtureValue(calm))]).toEqual([true, []]);
  expect([names(fixtureValue(omen)).includes("Little Tuck"), names(fixtureValue(omen)).length]).toEqual([false, 7]);
  const report = { us: 0, them: 0, players: [2, 3, 4, 5, 6, 7].map(number => ({ number, spp: 0, casualty: "none" as const, touchdowns: 0, played: true })) };
  expect(applyFixture(fixtureValue(omen), fixtureValue(leagueFixtures[2]), report).club[0]).toMatchObject({ starts: [true], out: 0 });
});

it("reads the Lamplighters’ line-up out of Venn’s book, and no other club’s", () => {
  const reader = [clubPlayer(11, { name: "Kettle Marsh", recruit: "kettle" })];
  expect(["week:3", "week:4", "week:5"].map(at => informant(club({ club: reader, at })))).toEqual([undefined, "Kettle Marsh has read Venn’s book.", undefined]);
});
