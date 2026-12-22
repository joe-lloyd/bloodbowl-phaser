import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { actTwoSchema, type ActTwo, type ClubPlayer } from "../../src/boundary/careerActTwo";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { leagueFixtures } from "../../src/ui/career/act2/league";
import { applyFixture, outcomeOf } from "../../src/ui/career/act2/result";
import { redeal } from "../../src/ui/career/act2/signing";
import { alfsList } from "../../src/ui/career/act2/standIns";
import { fixtureTeam } from "../../src/ui/career/act2/teams";
import { deckIds } from "../../src/ui/career/act2/deck";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.DWARF, results: [] };

function player(number: number, out = 0): ClubPlayer {
  return { id: "recruit:" + String(number), name: "Local " + String(number), number, roster: RosterName.HUMAN, position: "Human Lineman",
    spp: 0, advancements: 0, skills: [], promoted: false, out };
}

function club(players: ClubPlayer[]): ActTwo {
  return { step: 5, club: players, lost: [], deck: { order: [...deckIds], board: [], gone: [], kin: {} }, crowns: 30, rentPaid: 0, supporters: 30, flags: { tam: "signed" } };
}

const shortHanded = club([player(2), player(3), player(4), player(5, 1), player(11), player(12, 2)]);

it("fills a short side to seven with free Loner linemen from the crew, for one fixture", () => {
  const team = fixtureTeam(run, shortHanded);
  const borrowed = team.players.filter(p => p.playerKind === "journeyman");
  expect(team.players.map(p => [p.number, p.playerName])).toEqual([
    [2, "Local 2"], [3, "Local 3"], [4, "Local 4"], [11, "Local 11"], [17, "Dray"], [18, "Oakum"], [19, "Peg"],
  ]);
  expect(borrowed.map(p => [p.positionName, p.artRoster, p.skills.find(s => s.type === "Loner")?.parameter])).toEqual(
    borrowed.map(() => ["Dwarf Lineman", "Dwarf", "4+"]));
  for (const p of borrowed) p.status = PlayerStatus.DEAD;
  const after = applyFixture(shortHanded, fixtureValue(leagueFixtures[0]), outcomeOf(team, { [team.id]: 1, them: 1 }));
  expect(after.club.map(p => [p.number, p.out])).toEqual([[2, 0], [3, 0], [4, 0], [5, 0], [11, 0], [12, 1]]);
  expect([after.lost, after.supporters]).toEqual([[], 31]);
});

it("leaves a side of seven alone and says who Alf has found for a shorter one", () => {
  const full = club([2, 3, 4, 5, 6, 7, 8].map(number => player(number)));
  expect(fixtureTeam(run, full).players).toHaveLength(7);
  expect(alfsList(shortHanded).words.map(beat => beat.text)).toEqual(expect.arrayContaining([
    "I’ve counted twice. We’ve got four fit to play.",
    expect.stringContaining("Dray, Oakum and Peg will turn out for one match."),
  ]));
});

it("deals a card for every shirt short of eleven after a disaster, and saves the bigger board", () => {
  const dealt = redeal(shortHanded, ids => ids);
  expect(dealt.deck.board).toHaveLength(5);
  expect(actTwoSchema.parse(dealt).deck.board).toEqual(deckIds.slice(0, 5));
  expect(redeal(club(shortHanded.club.slice(0, 3)), ids => ids).deck.board).toHaveLength(8);
});
