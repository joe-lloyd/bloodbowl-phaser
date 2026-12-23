import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import type { ActTwo, ClubPlayer } from "../../src/boundary/careerActTwo";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";
import { passed } from "../../src/ui/career/act2/actThreeFinal";
import { dayLimit } from "../../src/ui/career/act2/errands";
import { promotionRound } from "../../src/ui/career/act2/league";
import { beforeScene, promotionEvent } from "../../src/ui/career/act2/promotionScenes";
import { becomes, duePromotion, promote } from "../../src/ui/career/act2/promotions";
import { advance, nextStep } from "../../src/ui/career/act2/script";
import { fixtureTeam, opponentTeam } from "../../src/ui/career/act2/teams";
import { clubPlayer } from "../utils/clubPlayer";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.DWARF, results: [] };
const thalen = clubPlayer(8, { name: "Thalen", cast: "rook", roster: RosterName.DARK_ELF, position: "Dark Elf Lineman", spp: 7 });
const tam = clubPlayer(9, { name: "Tam", cast: "tam", spp: 6 });
const minn = clubPlayer(6, { name: "Minn", cast: "minn", roster: RosterName.SKAVEN, position: "Skaven Lineman", spp: 6 });
const wick = clubPlayer(5, { name: "Wick", cast: "wick", roster: RosterName.SKAVEN, position: "Skaven Lineman" });

function club(extra: Partial<ActTwo> = {}): ActTwo {
  return { step: 0, at: "3:final", act: 3, club: [2, 3, 4, 7, 11, 12, 13].map(number => clubPlayer(number)), lost: [], fixtures: [],
    deck: { order: [], board: [], gone: [], kin: {} }, crowns: 20, rentPaid: 70, supporters: 40, flags: { tam: "signed", walter: "us" }, ground: { towpath: 2 }, ...extra };
}

it.each<[string, ClubPlayer[], string | undefined]>([
  ["Thalen", [thalen], "rook"],
  ["Thalen beside a player off the board", [clubPlayer(11, { recruit: "haddie" }), thalen], "rook"],
  ["Tam", [tam], "tam"],
  ["Minn while Wick waits", [minn, wick], undefined],
  ["Minn after Wick", [minn, { ...wick, promoted: true }], "minn"],
  ["Minn with Wick gone", [minn], "minn"],
])("calls the Act III promotion for %s, and none of them in Act II", (_, players, due) => {
  const { act: _three, ...actTwo } = club({ club: players, at: "fixture:4" });
  expect([duePromotion(club({ club: players })), duePromotion(actTwo)]).toEqual([due, undefined]);
});

it("holds a promotion back until the match under way is over", () => {
  expect([duePromotion(club({ club: [tam] })), duePromotion(club({ club: [tam] }), true)]).toEqual(["tam", undefined]);
});

it("offers Thalen two Dark Elf positions and moves him to the one picked", () => {
  const event = fixtureValue(promotionEvent("rook"));
  const positions = becomes(thalen);
  expect(positions).toEqual(["Dark Elf Runner", "Dark Elf Blitzer"]);
  expect(beforeScene(event, positions).words.at(-1)?.replies?.map(reply => reply.label)).toEqual(["Make him our Dark Elf Runner.", "Make him our Dark Elf Blitzer."]);
  expect(promote(club({ club: [thalen] }), { cast: "rook", position: "Dark Elf Blitzer" }).club[0]).toMatchObject({ position: "Dark Elf Blitzer", promoted: true, spp: 1 });
});

it("runs from the count to the record page with or without the eliminator behind it", () => {
  let two = club({ at: "3:eliminator" });
  const titles = Array.from({ length: 6 }, () => {
    two = advance(two);
    return nextStep(two)?.title;
  });
  expect(titles).toEqual(["The wall", "Week 6", "One more booking", "Promotion final · Lamplighters away", "Up", "Promoted"]);
});

it("takes the days owed to Lug’s shift out of the last week only", () => {
  const ground = { towpath: 2, owed: 2 };
  expect(["3:week:5", "3:week:6"].map(at => dayLimit(club({ at, ground })))).toEqual([3, 1]);
  expect(dayLimit(club({ at: "3:week:6" }))).toBe(3);
});

function words(two: ActTwo) {
  return passed(two).words.map(beat => beat.text).join(" ");
}

it("cuts the dead into the wall, or seven flowers", () => {
  const lost = [{ name: "Pip", number: 4, cause: "dead" as const, fixture: 0 }, { name: "Mull Graddock", number: 11, cause: "poached" as const, fixture: 3 }];
  expect(words(club({ lost }))).toContain("Pip. Read them out while I cut them.");
  expect(words(club({ lost }))).not.toContain("Mull");
  expect(words(club())).toContain("Seven flowers, then.");
});

it("books Walter on the side he picked for the promotion final", () => {
  const sides = (["us", "them"] as const).map(walter => club({ flags: { walter } }))
    .map(two => [fixtureTeam(run, two, promotionRound.final.club), opponentTeam(promotionRound.final, two)].map(team => team.players.filter(p => p.playerName === "Big Walter").length));
  expect(sides).toEqual([[1, 0], [0, 1]]);
});
