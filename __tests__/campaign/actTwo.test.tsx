import { beforeEach, expect, it } from "vitest";
import { storedCareer, type Career, type Result } from "../../src/boundary/career";
import { cacheSaves, openBook, snapshot } from "../../src/boundary/careerBook";
import type { ClubPlayer } from "../../src/boundary/careerActTwo";
import { RosterName } from "../../src/types/Team";
import { beginActTwo } from "../../src/ui/career/act2";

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
  id: "recruit:docker", name: "Cobb", number: 11, roster: RosterName.HUMAN, position: "Human Lineman", recruit: "docker",
  spp: 4, advancements: 1, skills: ["Block"], promoted: false, out: 2, revealed: true,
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
      deck: { order: ["a", "b"], board: ["c"], gone: ["d"], kin: { d: 1 } },
      fixtures: [{ opponent: "Gatekeepers", us: 2, them: 1, home: true }],
      days: ["Train", "Work"],
      flags: { tam: "signed", brass: "stayed", pip: "paid", kit: "sent", walter: "us" },
    } };
    cacheSaves(null, [snapshot(full)], "local");
    expect(openBook(null).active).toEqual(full);
  },
);

it("carries the whole cast into Act II after a Cup win", () => {
  const two = beginActTwo(finished(["us", "us", "them"]), keep);
  expect(two.club.map(p => [p.number, p.name, p.position, p.roster, p.promoted, p.spp])).toEqual([
    [2, "Brass", "Human Lineman", "Human", false, 0],
    [3, "Ash", "Orc Lineman", "Orc", false, 0],
    [4, "Pip", "Goblin Lineman", "Goblin", false, 0],
    [5, "Wick", "Skaven Lineman", "Skaven", false, 0],
    [6, "Minn", "Skaven Lineman", "Skaven", false, 0],
    [7, "Nell", "Ogre Blocker", "Ogre", true, 0],
    [8, "Rook", "Dwarf Lineman", "Dwarf", false, 0],
  ]);
  expect(two).toMatchObject({ step: 0, lost: [], crowns: 30, supporters: 30, rentPaid: 0, flags: {},
    deck: { order: [], board: [], gone: [], kin: {} } });
});

it("leaves a dead player’s shirt empty and pays less for a lost Cup", () => {
  const two = beginActTwo(finished(["them", "us", "them"], [{ number: 4, name: "Pip" }, { number: 3, name: "Local 3.1" }]), keep);
  expect(two.club.map(p => p.name)).toEqual(["Brass", "Ash", "Wick", "Minn", "Nell", "Rook"]);
  expect(two.lost).toEqual([{ name: "Pip", number: 4, cause: "dead", fixture: 0 }]);
  expect([two.crowns, two.supporters]).toEqual([20, 20]);
});
