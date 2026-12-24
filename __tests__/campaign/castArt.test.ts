import { expect, it } from "vitest";
import { origins, type Career, type Result } from "../../src/boundary/career";
import { playerSchema } from "../../src/boundary/schemas/Player";
import { ballGrip } from "../../src/game/elements/ballGrip";
import { groundShift } from "../../src/game/presentation/groundContact";
import { artPositionOf, modelFor, rosterModels } from "../../src/game/presentation/playerArt";
import { fixtureValue } from "../../src/testing/fixtureValue";
import type { Player } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { clubTeam } from "../../src/ui/career/act2/teams";
import { prepareDrive, prepareOuting } from "../../src/ui/career/drives";
import { clubPlayer } from "../utils/clubPlayer";

const blank: Result = { side: "draw", number: 0, choice: 0, scorer: "", turns: 2, dead: [], hurt: [] };
const played = (count: number, last: Partial<Result> = {}): Career => ({
  club: "Rags", name: "Renn", talent: "Block", origin: "Orc", crew: RosterName.HUMAN,
  results: Array.from({ length: count }, (_, i) => i === count - 1 ? { ...blank, ...last } : blank),
});
const model = (player: Player) => modelFor(fixtureValue(player.artRoster), artPositionOf(player));
const drawn = (players: Player[]) => players.map(player => [player.playerName, model(player)]);
const side = (run: Career, team: 0 | 1, choice = 0) => drawn(prepareDrive(run, choice).teams[team].players);

it("draws Ash and Nell as themselves in Act I", () => {
  expect(side(played(5), 0, 1)).toEqual([
    ["Ash", "career_ash"], ["Bell", "human_lineman"], ["Thalen", "de_lineman"], ["Pip", "goblin_lineman"],
    ["Wick", "skaven_lineman"], ["Minn", "skaven_lineman"], ["Nell", "career_nell"],
  ]);
});

it.each([
  ["Human", "Male", "career_human_m"], ["Human", "Female", "career_human_f"],
  ["Orc", "Male", "career_orc_m"], ["Orc", "Female", "career_orc_f"],
  ["Elf", "Male", "career_elf_m"], ["Elf", "Female", "career_elf_f"],
  ["Chaos cultist", "Male", "career_cultist_m"], ["Chaos cultist", "Female", "career_cultist_f"],
  ["Necromancer", "Male", "career_necromancer_m"], ["Necromancer", "Female", "career_necromancer_f"],
  ["Skaven", "Male", "career_skaven_m"], ["Skaven", "Female", "career_skaven_f"],
  ["Goblin", "Male", "career_goblin_m"], ["Goblin", "Female", "career_goblin_f"],
  ["Wood Elf", "Male", "career_woodelf_m"], ["Wood Elf", "Female", "career_woodelf_f"],
] as const)("draws the %s %s coach as their own hero, with a hand for the throw and a landing on the square", (origin, gender, hero) => {
  expect(side({ ...played(0), origin, gender }, 0)[0]).toEqual(["Renn", hero]);
  const body = hero.slice(-1);
  expect(ballGrip(hero, "pass/se/8", body)).toHaveProperty("x");
  const { x, y } = groundShift(hero + "/" + body, "fall/se/15");
  expect(Math.hypot(x, y)).toBeGreaterThan(3);
});

it("draws a coach saved without a gender with the body of their old portrait", () => {
  expect(origins.map(origin => side({ ...played(0), origin }, 0)[0]?.[1])).toEqual([
    "career_human_m", "career_orc_f", "career_elf_m", "career_cultist_f",
    "career_necromancer_m", "career_skaven_m", "career_goblin_m", "career_woodelf_f",
  ]);
});

it("tells an Orc woman coach called Ash from Ash", () => {
  const run: Career = { ...played(1), name: "Ash", gender: "Female", week: { days: [] } };
  expect(drawn(prepareOuting(run, "Pip", 0).teams[0].players.slice(0, 2))).toEqual([["Ash", "career_orc_f"], ["Ash", "career_ash"]]);
});

it.each([
  ["the stand-in for a hurt Ash", side(played(6, { choice: 1, hurt: [1] }), 0)[0], ["Stand-in 1", "human_lineman"]],
  ["Big Walter", side(played(3), 1)[0], ["Big Walter", "ogre_blocker"]],
  ["an opposing Orc", side(played(3), 1)[1], ["Bolt", "orc_lineman"]],
])("keeps the regular art for %s", (_, shown, expected) => {
  expect(shown).toEqual(expected);
});

it("draws Ash and Nell as themselves in Act II, also after a promotion, and nobody who takes a shirt", () => {
  const club = [
    clubPlayer(3, { name: "Ash", cast: "ash", roster: RosterName.ORC, position: "Orc Blitzer", promoted: true }),
    clubPlayer(7, { name: "Nell", cast: "nell", roster: RosterName.OGRE, position: "Ogre Blocker" }),
    clubPlayer(11, { name: "Gravy Hask", recruit: "gravy", roster: RosterName.ORC, position: "Orc Lineman", tie: "Took Ash’s shirt." }),
  ];
  expect(drawn(clubTeam({ club: "Rags", crew: RosterName.HUMAN }, { club }).players)).toEqual([
    ["Ash", "career_ash"], ["Nell", "career_nell"], ["Gravy Hask", "orc_lineman"],
  ]);
});

it("resumes a match with the art it was saved with", () => {
  const ash = fixtureValue(prepareDrive(played(5), 1).teams[0].players[0]);
  const { artPosition: _own, ...before } = { ...ash, artRoster: RosterName.ORC };
  const resumed = [ash, before].map(player => playerSchema.parse(player));
  expect(resumed.map(player => model(player))).toEqual(["career_ash", "orc_lineman"]);
});

it("adds nothing to what an Orc or Ogre team loads", () => {
  expect([...rosterModels("Orc"), ...rosterModels("Ogre")].filter(name => name.startsWith("career_"))).toEqual([]);
});

it.each(["career_ash", "career_nell"])("gives %s a hand for the throw and lays her on her square", name => {
  expect(ballGrip(name, "pass/se/8", "f")).toHaveProperty("x");
  const { x, y } = groundShift(name + "/f", "fall/se/15");
  expect(Math.hypot(x, y)).toBeGreaterThan(5);
});
