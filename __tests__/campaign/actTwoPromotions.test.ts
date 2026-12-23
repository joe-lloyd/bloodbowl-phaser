import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import type { ActTwo, ClubPlayer } from "../../src/boundary/careerActTwo";
import { ballOf } from "../../src/game/rules/balls";
import { learn, skillOffer } from "../../src/ui/career/act2/development";
import { promotionDrive } from "../../src/ui/career/act2/promotionDrive";
import { duePromotion, promote, promotions } from "../../src/ui/career/act2/promotions";
import { clubTeam } from "../../src/ui/career/act2/teams";
import { recruit } from "../../src/ui/career/squad";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const beforeFixture = "fixture:1";
const beforeScene = "letter";

const rosters = {
  ash: RosterName.ORC, brass: RosterName.HUMAN, pip: RosterName.GOBLIN, wick: RosterName.SKAVEN, minn: RosterName.SKAVEN,
  nell: RosterName.OGRE, rook: RosterName.DARK_ELF, tam: RosterName.HUMAN, kit: RosterName.HUMAN,
} as const;

function castMember(cast: keyof typeof rosters, extra: Partial<ClubPlayer> = {}): ClubPlayer {
  const roster = rosters[cast];
  return { id: "cast:" + cast, name: cast, number: Object.keys(rosters).indexOf(cast) + 2, roster, cast,
    position: recruit(roster).positionName, spp: 6, advancements: 0, skills: [], promoted: false, out: 0, ...extra };
}

const cobb: ClubPlayer = { id: "recruit:docker", name: "Cobb", number: 11, roster: RosterName.HUMAN, position: "Human Lineman",
  recruit: "docker", spp: 14, advancements: 0, skills: ["Stand Firm"], promoted: false, out: 0 };

function club(players: ClubPlayer[], flags: ActTwo["flags"] = {}, at = beforeFixture): ActTwo {
  return { step: 0, at, club: players, lost: [], deck: { order: [], board: [], gone: [], kin: {} },
    crowns: 30, rentPaid: 0, supporters: 30, flags };
}

it("charges a chosen primary skill at the first and then the second cost band and labels it as earned", () => {
  const first = learn(club([cobb]), cobb.id, "Block");
  const second = learn(first, cobb.id, "Tackle");
  expect([first, second].map(two => two.club[0]).map(p => [p?.spp, p?.advancements, p?.skills])).toEqual([
    [8, 1, ["Stand Firm", "Block"]],
    [0, 2, ["Stand Firm", "Block", "Tackle"]],
  ]);
  expect(clubTeam(run, second).players[0]?.advancements?.map(a => a.name)).toEqual(["Block", "Tackle"]);
});

it.each([
  ["a skill outside the primary list", { player: cobb, skill: "Dodge" }],
  ["a cast member still filling the bar", { player: castMember("ash", { spp: 10 }), skill: "Block" }],
  ["a player short of the cost", { player: { ...cobb, spp: 5 }, skill: "Block" }],
] as const)("refuses %s", (_, { player, skill }) => {
  const two = club([player]);
  expect(learn(two, player.id, skill)).toBe(two);
  expect(skillOffer(player)?.skills.includes(skill)).not.toBe(true);
});

it.each([
  ["Ash with a full bar", club([castMember("ash")]), "ash"],
  ["Ash before a scene", club([castMember("ash")], {}, beforeScene), undefined],
  ["Ash one SPP short", club([castMember("ash", { spp: 5 })]), undefined],
  ["Ash injured", club([castMember("ash", { out: 1 })]), undefined],
  ["Brass in the club", club([castMember("brass")]), "brass"],
  ["Brass gone and Wick next", club([castMember("wick")], { brass: "left" }), "wick"],
  ["Pip before his debt", club([castMember("pip")]), undefined],
  ["Pip after his debt", club([castMember("pip")], { pip: "thrown" }), "pip"],
  ["Kit sent home", club([castMember("kit")], { kit: "sent" }), undefined],
  ["Kit signed", club([castMember("kit")], { kit: "signed" }), "kit"],
  ["Minn before Wick", club([castMember("minn"), castMember("wick", { spp: 0 })]), undefined],
  ["Minn after Wick, Thalen and Tam", club([castMember("minn"), castMember("wick", { promoted: true }), castMember("rook"), castMember("tam")]), undefined],
] as const)("calls the promotion due for %s", (_, two, due) => {
  expect(duePromotion(two)).toBe(due);
});

it("moves a promoted player to the new position, keeps earned skills and spends the bar", () => {
  const two = club([castMember("kit", { spp: 7, skills: ["Block"] })], { kit: "signed" });
  const after = promote(two, { cast: "kit", position: "Human Catcher" });
  expect(after.club[0]).toMatchObject({ position: "Human Catcher", promoted: true, spp: 1, skills: ["Block"], advancements: 0 });
  expect(clubTeam(run, after).players[0]?.skills.map(s => s.type)).toEqual(expect.arrayContaining(["Catch", "Dodge", "Block"]));
  expect(promote(after, { cast: "kit", position: "Human Catcher" })).toBe(after);
  expect(promote(two, { cast: "kit", position: "Human Blitzer" })).toBe(two);
});

const promoted = (["ash", "brass", "wick", "pip", "kit", "minn"] as const)
  .flatMap(cast => (promotions[cast]?.becomes ?? []).map(position => [cast, position] as const));

it.each(promoted)("finds %s’s new position %s on the right roster", (cast, position) => {
  expect(recruit(rosters[cast], position).positionName).toBe(position);
});

it("starts the promotion drive with the player in the new position on the ball", () => {
  const two = club([castMember("ash"), castMember("brass", { spp: 0 }), castMember("pip", { spp: 0 }), castMember("nell")]);
  const drive = fixtureValue(promotionDrive(run, two, { cast: "ash", position: "Orc Blitzer" }));
  const [ash, ...mates] = drive.teams[0].players;
  expect([ash?.playerName, ash?.positionName, mates.map(p => p.playerName)]).toEqual(["ash", "Orc Blitzer", ["brass", "pip"]]);
  expect(ballOf(drive.opening.state, fixtureValue(ash))).not.toBe(undefined);
  expect([drive.play.turns, drive.index, drive.call]).toEqual([3, -1, "My call. Watch the arrows."]);
});
