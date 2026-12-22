import { expect, it } from "vitest";
import type { ActTwo, ClubPlayer } from "../../src/boundary/careerActTwo";
import { leagueFixtures, standings } from "../../src/ui/career/act2/league";
import { applyFixture, outcomeOf } from "../../src/ui/career/act2/result";
import { clubTeam, opponentTeam } from "../../src/ui/career/act2/teams";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { InjuryType, PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";

type Shirt = Pick<ClubPlayer, "name" | "number" | "roster" | "position"> & Partial<ClubPlayer>;

const member = (shirt: Shirt): ClubPlayer => ({
  id: "cast:" + shirt.name.toLowerCase(), spp: 0, advancements: 0, skills: [], promoted: false, out: 0, ...shirt,
});

const ash = member({ name: "Ash", number: 3, roster: RosterName.ORC, position: "Orc Lineman", cast: "ash" });
const pip = member({ name: "Pip", number: 4, roster: RosterName.GOBLIN, position: "Goblin Lineman", cast: "pip", out: 1 });
const nell = member({ name: "Nell", number: 7, roster: RosterName.OGRE, position: "Ogre Blocker", cast: "nell",
  promoted: true, spp: 5, advancements: 1, skills: ["Block"] });
const cobb = member({ name: "Cobb", number: 11, roster: RosterName.HUMAN, position: "Human Lineman", id: "recruit:docker", recruit: "docker" });

function club(players: ClubPlayer[], fixtures: ActTwo["fixtures"] = []): ActTwo {
  return { step: 4, club: players, lost: [], deck: { order: [], board: [], gone: [], kin: {} },
    crowns: 30, rentPaid: 0, supporters: 30, fixtures, flags: {} };
}

const inkEaters = fixtureValue(leagueFixtures[0]);
const saltWitches = fixtureValue(leagueFixtures[1]);
const wake = fixtureValue(leagueFixtures[2]);
const played = { opponent: "Ink Eaters", us: 1, them: 0, home: true };

it("pays a home win with a touchdown and keeps the SPP and injuries", () => {
  const after = applyFixture(club([ash, pip, nell]), inkEaters, { us: 1, them: 0, players: [
    { number: 3, spp: 4, casualty: "none", touchdowns: 0 },
    { number: 7, spp: 6, casualty: "miss-next-game", touchdowns: 0 },
    { number: 4, spp: 2, casualty: "serious", touchdowns: 0 },
  ] });
  expect(after.club.map(p => [p.name, p.spp, p.out])).toEqual([["Ash", 4, 0], ["Pip", 0, 0], ["Nell", 6, 1]]);
  expect([after.crowns, after.supporters]).toEqual([47, 33]);
  expect(after.fixtures).toEqual([played]);
  expect(after.lost).toEqual([]);
});

it("buries a recruit after an away loss and sidelines a seriously hurt player", () => {
  const after = applyFixture(club([ash, cobb], [played]), saltWitches, { us: 0, them: 2, players: [
    { number: 3, spp: 1, casualty: "serious", touchdowns: 0 },
    { number: 11, spp: 0, casualty: "dead", touchdowns: 0 },
  ] });
  expect(after.club.map(p => [p.name, p.spp, p.out])).toEqual([["Ash", 1, 2]]);
  expect(after.lost).toEqual([{ name: "Cobb", number: 11, cause: "dead", fixture: 2 }]);
  expect([after.crowns, after.supporters]).toEqual([31, 28]);
  expect(after.fixtures?.at(-1)).toEqual({ opponent: "Salt Witches", us: 0, them: 2, home: false });
});

it("turns a cast death into two fixtures out", () => {
  const after = applyFixture(club([ash, nell]), wake, { us: 1, them: 1, players: [
    { number: 3, spp: 2, casualty: "dead", touchdowns: 0 },
    { number: 7, spp: 5, casualty: "none", touchdowns: 0 },
  ] });
  expect(after.club.map(p => [p.name, p.spp, p.out])).toEqual([["Ash", 2, 2], ["Nell", 5, 0]]);
  expect(after.lost).toEqual([]);
  expect([after.crowns, after.supporters]).toEqual([44, 31]);
});

it("fields the fit squad with its SPP and skills and reads casualties back", () => {
  const team = clubTeam({ club: "Low Ward Rags", crew: RosterName.HUMAN }, club([ash, pip, nell, cobb]));
  expect(team.advancementMode).toBe("advanced-league");
  expect(team.players.map(p => [p.number, p.playerName, p.positionName, p.spp, p.advancements?.length])).toEqual([
    [3, "Ash", "Orc Lineman", 0, 0], [7, "Nell", "Ogre Blocker", 5, 1], [11, "Cobb", "Human Lineman", 0, 0],
  ]);
  expect(team.players[1]?.skills.map(s => s.type)).toContain("Block");
  fixtureValue(team.players[0]).injuries.push(InjuryType.NIGGLING_INJURY, InjuryType.MISS_NEXT_GAME);
  fixtureValue(team.players[1]).injuries.push(InjuryType.BADLY_HURT);
  fixtureValue(team.players[2]).status = PlayerStatus.DEAD;
  expect(outcomeOf(team, { [team.id]: 2, rivals: 1 })).toEqual({ us: 2, them: 1, players: [
    { number: 3, spp: 0, casualty: "serious", touchdowns: 0, played: false }, { number: 7, spp: 5, casualty: "badly-hurt", touchdowns: 0, played: false }, { number: 11, spp: 0, casualty: "dead", touchdowns: 0, played: false },
  ] });
  const conceded = [outcomeOf(team, { [team.id]: 1, rivals: 0 }, team.id), outcomeOf(team, { [team.id]: 0, rivals: 0 }, "rivals")];
  expect(conceded.map(o => [o.us, o.them])).toEqual([[1, 2], [1, 0]]);
});

it("builds each opponent from its roster template under the club's name", () => {
  const teams = leagueFixtures.map(fixture => opponentTeam(fixture, { lost: [], flags: {} }));
  expect(teams.map(t => [t.name, t.rosterName])).toEqual([
    ["Ink Eaters", "Skaven"], ["Salt Witches", "Amazon"], ["The Wake", RosterName.SHAMBLING_UNDEAD], ["Lamplighters", "Human"],
    ["Gatekeepers", "Dwarf"], ["Riveters", "Orc"], ["Snowcaps", "Norse"],
  ]);
  const walter = teams[3]?.players.find(p => p.playerName === "Big Walter");
  expect([walter?.positionName, walter?.playerKind, walter?.skills.map(s => s.type)]).toEqual(["Ogre Blocker", "star", expect.arrayContaining(["Block", "Guard"])]);
});

it("plays every club once in seven rounds and scores the table 3-1-0", () => {
  const run = { name: "Renn", club: "Low Ward Rags" };
  const season = leagueFixtures.map(f => ({ opponent: f.club.name, us: 1, them: f.round % 2, home: f.home }));
  const table = standings(run, { fixtures: season });
  expect(table.map(r => r.played)).toEqual(Array.from({ length: 8 }, () => 7));
  expect(table.reduce((n, r) => n + r.won, 0)).toBe(table.reduce((n, r) => n + r.lost, 0));
  expect(table.find(r => r.club === "Low Ward Rags")).toMatchObject({ won: 3, drawn: 4, lost: 0, points: 13 });
});

it("keeps a career club apart from a league opponent with the same name", () => {
  const table = standings({ name: "Renn", club: "Ink Eaters" }, { fixtures: [played] });
  expect(table).toHaveLength(8);
  expect(table.filter(r => r.club === "Ink Eaters").map(r => [r.ours, r.played, r.points])).toEqual([[true, 1, 3], [false, 1, 0]]);
});
