import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { actTwoSchema, type ActTwo } from "../../src/boundary/careerActTwo";
import { RosterName } from "../../src/types/Team";
import { promotionRound } from "../../src/ui/career/act2/league";
import { outcomeOf, replayed } from "../../src/ui/career/act2/result";
import { advance, comingFixture, nextStep, placed } from "../../src/ui/career/act2/script";
import { count, gateHung, points, qualified, towpath } from "../../src/ui/career/act2/secondGate";
import { fixtureTeam, opponentTeam } from "../../src/ui/career/act2/teams";
import { clubPlayer } from "../utils/clubPlayer";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const rounds = ["Gatekeepers", "Riveters", "Salt Witches", "Ink Eaters"];
const scored = (...goals: number[]) => goals.map((us, i) => ({ opponent: rounds[i] ?? "", us, them: 1, home: i === 0 }));

function club(extra: Partial<ActTwo> = {}): ActTwo {
  return { step: 0, at: "3:week:4", act: 3, club: [2, 3, 4, 5, 6, 7, 8].map(number => clubPlayer(number)), lost: [], fixtures: scored(2, 1, 1, 2),
    deck: { order: [], board: [], gone: [], kin: {} }, crowns: 20, rentPaid: 70, supporters: 40, flags: { tam: "signed", kit: "signed" }, ground: { towpath: 1 }, ...extra };
}

it("counts eight points from the first four matches as going straight through", () => {
  const eight = club();
  const seven = club({ fixtures: scored(2, 2, 1, 0) });
  expect([points(eight), points(seven), points(club({ fixtures: [...scored(2, 2, 1, 0), ...scored(9)] }))]).toEqual([8, 7, 7]);
  expect([qualified(eight), qualified(seven)]).toEqual([true, false]);
  expect([eight, seven].map(two => count(two).words[0]?.text.slice(0, 9))).toEqual(["8 points.", "7 points."]);
});

it("gives a club with eight points a week off, and anybody else the eliminator", () => {
  const clubs = [club({ at: "3:week:5" }), club({ at: "3:week:5", fixtures: scored(0, 0, 0, 2) })];
  expect(clubs.map(two => [comingFixture(two)?.club.name, nextStep(advance(two))?.title])).toEqual([
    [undefined, "The promotion final"], ["Gatekeepers", "Eliminator · Gatekeepers away"]]);
});

it("changes nothing after an eliminator that was not won, except to say so", () => {
  const two = club({ at: "3:eliminator", lines: [{ text: "Work", crowns: 4, supporters: 0 }] });
  const team = fixtureTeam(run, two);
  const drawn = replayed(two, outcomeOf(team, { [team.id]: 1, them: 1 }));
  expect(drawn).toEqual({ ...two, lines: [{ text: "Drew 1 – 1 · Play it again", crowns: 0, supporters: 0 }] });
});

it("puts a day on the towpath for goods carried up it, or two crowns once it is finished", () => {
  const finished = club({ ground: { towpath: 2, roof: "done" } });
  expect(towpath.settle(club(), "won")).toMatchObject({ crowns: 20, ground: { towpath: 2 } });
  expect(towpath.settle(finished, "won")).toMatchObject({ crowns: 22, ground: { towpath: 2, roof: "done" } });
  expect(towpath.settle(finished, "lost")).toBe(finished);
});

it("finishes the towpath with Lug’s shift and owes them the missing days", () => {
  const hung = [0, 1, 2].map(days => gateHung(club({ ground: { towpath: days, treatment: true } })).ground);
  expect(hung).toEqual([2, 1, 0].map(owed => ({ towpath: 2, treatment: true, owed })));
  expect(actTwoSchema.parse(gateHung(club())).ground?.owed).toBe(1);
});

function wingers(two: ActTwo) {
  return [promotionRound.inkWorks, promotionRound.eliminator].map(fixture => opponentTeam(fixture, two).players.filter(p => p.playerName === "Kit").length);
}

it("lets Kit play for the Ink Eaters once, only in Act III and only if he was sent home", () => {
  const sent = club({ flags: { tam: "signed", kit: "sent" } });
  const { act: _three, ...actTwo } = sent;
  expect([sent, club(), actTwo].map(two => wingers(two))).toEqual([[1, 0], [0, 0], [0, 0]]);
});

it("opens the towpath for a save that stopped where the chapter used to end", () => {
  expect(nextStep(placed(club({ at: "3:soon", step: 44 })))?.title).toBe("The towpath");
});
