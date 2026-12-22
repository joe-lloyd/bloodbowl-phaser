import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import type { ActTwo } from "../../src/boundary/careerActTwo";
import { ballOf } from "../../src/game/rules/balls";
import { deck, deckIds } from "../../src/ui/career/act2/deck";
import { leagueFixtures } from "../../src/ui/career/act2/league";
import { applyFixture } from "../../src/ui/career/act2/result";
import { boardCards, canSign, redeal, reveal, sign } from "../../src/ui/career/act2/signing";
import { clubTeam } from "../../src/ui/career/act2/teams";
import { prepareTryout } from "../../src/ui/career/act2/tryoutDrive";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const necromancer: Career = { ...run, origin: "Necromancer" };
const backwards = (ids: string[]) => [...ids].reverse();

function mate(number: number) {
  return { id: "cast:" + String(number), name: "Mate " + String(number), number, roster: RosterName.ORC, position: "Orc Lineman",
    spp: 0, advancements: 0, skills: [], promoted: false, out: 0 };
}

function fresh(crowns = 30): ActTwo {
  const ash = { ...mate(3), id: "cast:ash", name: "Ash", cast: "ash" as const };
  const mates = [2, 4, 5, 6, 7, 8].map(number => mate(number));
  return { step: 1, club: [ash, ...mates], lost: [], deck: { order: [...deckIds], board: [], gone: [], kin: {} },
    crowns, rentPaid: 0, supporters: 20, flags: {} };
}

function bury(two: ActTwo, number: number): ActTwo {
  return applyFixture(two, fixtureValue(leagueFixtures[0]), { us: 0, them: 1, players: [{ number, spp: 0, casualty: "dead", touchdowns: 0 }] });
}

it("deals every card once before any card comes round again", () => {
  let two = redeal(fresh(), backwards);
  const dealt = [...two.deck.board];
  for (let week = 1; week < 6; week++) {
    two = redeal(two, backwards);
    dealt.push(...two.deck.board);
  }
  expect(dealt).toEqual(deckIds);
  expect(redeal(two, backwards).deck.board).toEqual(deckIds.slice(0, 4));
});

it("signs from the board for the fee into the lowest free shirt with the trade skill", () => {
  const two = redeal(fresh(), backwards);
  const signed = sign(sign(two, "gravy", run.origin), "tuck", run.origin);
  expect(signed.club.slice(7).map(p => [p.id, p.name, p.number, p.position, p.skills, p.revealed])).toEqual([
    ["recruit:gravy", "Gravy Hask", 11, "Human Lineman", ["Stand Firm"], false],
    ["recruit:tuck", "Little Tuck", 12, "Goblin Lineman", ["Sure Feet"], false],
  ]);
  expect(signed.crowns).toBe(19);
  expect(signed.deck.board).toEqual(["sable", "mull"]);
  expect(canSign(redeal(fresh(13), backwards), fixtureValue(deck[1]))).toBe(false);
  expect(sign(fresh(13), "gravy", run.origin)).toEqual(fresh(13));
});

it("brings a buried recruit back as kin only after the rest of the deck", () => {
  let two = bury(sign(redeal(fresh(), backwards), "gravy", run.origin), 11);
  expect(two.deck.gone).toEqual(["gravy"]);
  const seen: string[] = [];
  for (let week = 0; week < 6; week++) {
    two = redeal(two, backwards);
    seen.push(...two.deck.board);
  }
  expect(seen.indexOf("gravy")).toBe(deckIds.length - 1);
  expect(two.deck.kin).toEqual({ gravy: 1 });
  const kin = fixtureValue(boardCards(two, run.origin).find(view => view.card.id === "gravy"));
  expect([kin.name, kin.tie]).toEqual(["Mags Hask", "Gravy Hask’s sister."]);
  expect(sign(two, "gravy", run.origin).club.at(-1)).toMatchObject({ id: "kin:gravy:1", name: "Mags Hask", tie: "Gravy Hask’s sister." });
  const raised = fixtureValue(boardCards(two, necromancer.origin).find(view => view.card.id === "gravy"));
  expect([raised.name, raised.tie]).toEqual(["Gravy Hask", "Came back. Doesn’t talk about it."]);
});

it("keeps a tryout's reveal on the unsigned card and hands it to the signed recruit", () => {
  const two = redeal(fresh(), backwards);
  const tryout = fixtureValue(prepareTryout(run, two, "sable"));
  const [home] = tryout.drive.teams;
  const carrier = fixtureValue(home.players.find(p => ballOf(tryout.drive.opening.state, p) !== undefined));
  expect([carrier.playerName, carrier.number, home.players.map(p => p.playerName)]).toEqual(["Sable Orrin", 11, ["Sable Orrin", "Ash", "Mate 2"]]);
  expect([tryout.drive.opening.state.turn.turnNumber, tryout.drive.teams[1].players.length]).toEqual([5, 3]);
  const tried = reveal(two, "sable");
  expect(boardCards(tried, run.origin).map(view => view.revealed)).toEqual([false, true, false, false]);
  const signed = sign(tried, "sable", run.origin);
  expect([signed.club.at(-1)?.revealed, signed.deck.seen]).toEqual([true, []]);
});

it.each(deck.map(card => [card.id, card] as const))("fields %s once with the trade skill and the same face", (id, card) => {
  const signed = sign({ ...fresh(20), deck: { order: [], board: [id], gone: [], kin: {} } }, id, run.origin);
  const [first, again] = [clubTeam(run, signed), clubTeam(run, signed)].map(team => fixtureValue(team.players.find(p => p.number === 11)));
  const skills = fixtureValue(first).skills.map(s => s.type);
  expect(skills.filter(s => s === signed.club.at(-1)?.skills[0])).toHaveLength(1);
  expect(first?.artRoster).toBe(card.roster);
  expect(first?.appearance).toEqual(again?.appearance);
});
