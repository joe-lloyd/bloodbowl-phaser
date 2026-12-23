import { beforeEach, expect, it } from "vitest";
import { storedCareer, type Career, type Result } from "../../src/boundary/career";
import { cacheSaves, openBook, snapshot } from "../../src/boundary/careerBook";
import type { ClubPlayer } from "../../src/boundary/careerActTwo";
import { SkillType } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";
import { beginActTwo } from "../../src/ui/career/act2";
import { deckIds } from "../../src/ui/career/act2/deck";
import { placed } from "../../src/ui/career/act2/script";

const drive = (side: Result["side"], dead: Result["dead"] = []): Result =>
  ({ side, scorer: "", number: 0, turns: 3, choice: 0, dead, hurt: [] });

function finished(cup: Result["side"][], dead: Result["dead"] = [], route: "calendar" | "original" = "calendar"): Career {
  const road = Array.from({ length: 16 }, (_, i) => drive("us", i === 9 ? dead : []));
  const week: Career["week"] = { days: ["Pip", "Wick", "Nell", "Brass", "Training", "Training"], honest: true };
  return {
    name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.DWARF,
    ...(route === "calendar" && { week }),
    results: [...road, ...cup.map(side => drive(side))],
  };
}

const signing: ClubPlayer = {
  id: "kin:gravy:1", name: "Mags Hask", number: 11, roster: RosterName.HUMAN, position: "Human Lineman", recruit: "gravy",
  spp: 4, advancements: 1, skills: ["Stand Firm", "Block"], promoted: false, out: 2, revealed: true, tie: "Gravy Hask’s sister.",
};

const keep = (ids: string[]) => ids;

beforeEach(() => { localStorage.clear(); });

it.each([
  ["plain", { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: "Human", results: [drive("draw")] }],
  ["wrapped", { lowWard: { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: "Human",
    week: { days: [], honest: true }, results: [drive("draw")] } }],
])("still reads a %s Act I save with no Act II", (_, save) => {
  const run = storedCareer.parse(save);
  expect(run.actTwo).toBeUndefined();
  expect(run.results).toEqual([drive("draw")]);
});

it.each(["calendar", "original"] as const)(
  "keeps every Act II field through a save on the %s route",
  route => {
    const run = finished(["us", "us", "them"], [], route);
    const two = beginActTwo(run, keep);
    const full: Career = { ...run, actTwo: {
      ...two, step: 3, rentPaid: 10, club: [...two.club, signing],
      deck: { order: ["a", "b"], board: ["c"], gone: ["d"], kin: { d: 1 }, seen: ["c"], vouch: { card: "c", by: "minn" } },
      fixtures: [{ opponent: "Gatekeepers", us: 2, them: 1, home: true }],
      days: ["Train", "Work"],
      seized: true,
      lines: [{ text: "Rent unpaid · Tallow took the re-roll", crowns: 0, supporters: -3 }],
      flags: { tam: "signed", brass: "stayed", pip: "paid", kit: "sent", walter: "us" },
    } };
    cacheSaves(null, [snapshot(full)], "local");
    expect(openBook(null).active).toEqual(full);
  },
);

it("reads an Act II save written before recruits had ties, tryouts or a week", () => {
  const run = finished(["us", "us", "us"]);
  const parsed = storedCareer.parse({ ...run, actTwo: { ...beginActTwo(run, keep), deck: { order: ["a"], board: [], gone: [], kin: {} } } });
  expect(parsed.actTwo?.deck).toEqual({ order: ["a"], board: [], gone: [], kin: {} });
});

it("carries the whole cast into Act II after a Cup win", () => {
  const two = beginActTwo(finished(["us", "us", "them"]), keep);
  expect(two.club.map(p => [p.number, p.name, p.position, p.roster, p.promoted, p.spp])).toEqual([
    [2, "Brass", "Human Lineman", "Human", false, 0],
    [3, "Ash", "Orc Lineman", "Orc", false, 0],
    [4, "Pip", "Goblin Lineman", "Goblin", false, 0],
    [5, "Wick", "Skaven Lineman", "Skaven", false, 0],
    [6, "Minn", "Skaven Lineman", "Skaven", false, 0],
    [7, "Nell", "Ogre Blocker", "Ogre", true, 0],
    [8, "Thalen", "Dark Elf Lineman", "Dark Elf", false, 0],
  ]);
  expect(two).toMatchObject({ step: 0, lost: [], crowns: 30, supporters: 30, rentPaid: 0, flags: {},
    deck: { order: deckIds.slice(4), board: deckIds.slice(0, 4), gone: [], kin: {} } });
});

it("knows Thalen by his old name when he died in Act I", () => {
  const two = beginActTwo(finished(["them", "us", "them"], [{ number: 3, name: "Rook" }]), keep);
  expect([two.lost, two.club.find(p => p.cast === "rook")]).toEqual([[{ name: "Thalen", number: 8, cause: "dead", fixture: 0 }], undefined]);
});

it.each([
  ["Dwarf Lineman", false, "Dark Elf Lineman"],
  ["Dwarf Blitzer", true, "Dark Elf Blitzer"],
  ["Skeleton Thrower", true, "Dark Elf Runner"],
])("turns a saved Rook who was a %s into Thalen and keeps what he earned", (position, promoted, becomes) => {
  const saved = beginActTwo(finished(["us", "us", "us"]), keep);
  const earned = { spp: 4, advancements: 1, skills: [SkillType.DODGE], out: 1, promoted };
  const rook: ClubPlayer = { id: "cast:rook", cast: "rook", name: "Rook", number: 8, roster: RosterName.DWARF, position, ...earned };
  const club = [...saved.club.slice(0, -1), rook];
  const two = placed({ ...saved, at: "week:3", club });
  expect(two.club.at(-1)).toEqual({ id: "cast:rook", cast: "rook", number: 8, name: "Thalen", roster: "Dark Elf", position: becomes, ...earned });
  expect(two.club.slice(0, -1)).toEqual(saved.club.slice(0, -1));
});

it("fills a dead player’s shirt free from the top of the deck and pays less for a lost Cup", () => {
  const two = beginActTwo(finished(["them", "us", "them"], [{ number: 4, name: "Pip" }, { number: 3, name: "Local 3.1" }]), keep);
  expect(two.club.map(p => p.name)).toEqual(["Brass", "Ash", "Wick", "Minn", "Nell", "Thalen", "Gravy Hask"]);
  expect(two.club.at(-1)).toMatchObject({ number: 4, recruit: "gravy", skills: ["Stand Firm"], tie: "Took Pip’s shirt." });
  expect(two.lost).toEqual([{ name: "Pip", number: 4, cause: "dead", fixture: 0 }]);
  expect(two.deck.board).toEqual(deckIds.slice(1, 5));
  expect([two.crowns, two.supporters]).toEqual([20, 20]);
});
