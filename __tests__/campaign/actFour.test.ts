import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { storedCareer, type Career } from "../../src/boundary/career";
import type { ActTwo } from "../../src/boundary/careerActTwo";
import { RosterName } from "../../src/types/Team";
import { otherSide, spareKey } from "../../src/ui/career/act2/actFourOpening";
import { beginActFour } from "../../src/ui/career/act2/acts";
import { swapShift, trainees } from "../../src/ui/career/act2/errands";
import { firstDivision } from "../../src/ui/career/act2/league";
import { applyFixture } from "../../src/ui/career/act2/result";
import { payWages } from "../../src/ui/career/act2/rota";
import { advance, nextStep, stepTitle } from "../../src/ui/career/act2/script";
import { standIns } from "../../src/ui/career/act2/standIns";
import { stories } from "../../src/ui/career/act2/stories";
import { fixtureTeam, opponentTeam } from "../../src/ui/career/act2/teams";
import { sameSeat } from "../../src/ui/career/act2/washHouse";
import { swapScene } from "../../src/ui/career/act2/weekScenes";
import { expression } from "../../src/ui/career/hero";
import { me, personName } from "../../src/ui/career/story";
import { clubPlayer } from "../utils/clubPlayer";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const ash = clubPlayer(3, { name: "Ash", cast: "ash" });
const haddie = clubPlayer(11, { name: "Haddie Rusk", recruit: "haddie", starts: [true] });
const squad = [ash, ...[2, 4, 5, 6, 7, 8].map(number => clubPlayer(number)), haddie];

function promoted(): ActTwo {
  return { step: 0, at: "act-three-over", act: 3, club: squad, lost: [], fixtures: [{ opponent: "Lamplighters", us: 2, them: 1, home: false }], annals: { two: { place: 2, fixtures: [] } },
    deck: { order: ["gill"], board: [], gone: [], kin: {} }, crowns: 20, rentPaid: 70, supporters: 40, flags: { tam: "signed" }, ground: { towpath: 2, roof: "done" } };
}

function friday(extra: Partial<ActTwo> = {}): ActTwo {
  return { ...beginActFour(promoted()), at: "4:wages", ...extra };
}

const paid = ["p2", "p4", "p5"];
const nights = (two: ActTwo) => two.club.filter(player => player.nights).map(player => player.number);

it("carries the promoted club into Act IV with Act III on record", () => {
  const four = beginActFour(promoted());
  expect(four).toMatchObject({ act: 4, fixtures: [], crowns: 20, ground: { roof: "done" }, annals: { two: { place: 2 }, three: { place: 1, fixtures: [{ opponent: "Lamplighters" }] } } });
  expect([four.club, stepTitle(four)]).toEqual([squad, "Act IV · The spare key"]);
  expect(storedCareer.parse({ ...run, actTwo: payWages(four, paid) }).actTwo).toEqual(payWages(four, paid));
});

it("runs from the key to the third fixture at Crown", () => {
  let two = beginActFour(promoted());
  const titles = Array.from({ length: 12 }, () => {
    const title = nextStep(two)?.title;
    two = advance(two);
    return title;
  });
  expect(titles).toEqual(["The spare key", "Week 1", "Fixture 1 · Kiln Men at Crown", "The other side of the book", "Friday", "The wash-house yard",
    "Week 2", "Fixture 2 · Crown", "The same seat", "Week 3", "Fixture 3 · Riveters at Crown", "Four home sides"]);
});

it("sends everybody it cannot pay to the night shift, except Ash", () => {
  const after = payWages(friday(), paid);
  expect([after.crowns, nights(after)]).toEqual([8, [6, 7, 8, 11]]);
  expect(nights(payWages(friday(), []))).toEqual([2, 4, 5, 6, 7, 8, 11]);
  expect(payWages(friday({ crowns: 11 }), paid)).toEqual(friday({ crowns: 11 }));
});

it("leaves the night shift out of the match and the training, and fills their places", () => {
  const after = payWages(friday(), paid);
  const numbers = fixtureTeam(run, after, firstDivision.crown.club).players.map(player => player.number);
  expect([numbers, standIns(after).length, trainees(after).map(player => player.number)]).toEqual([[3, 2, 4, 5, 17, 18, 19], 3, [3, 2, 4, 5]]);
});

it("never counts a night shift as a match on the bench, and takes no gate at Crown", () => {
  const two = payWages(friday(), paid);
  const players = fixtureTeam(run, two, firstDivision.crown.club).players.map(({ number, spp }) => ({ number, spp, casualty: "none" as const, touchdowns: 0, played: true }));
  const after = applyFixture(two, firstDivision.crown, { us: 1, them: 0, players });
  expect(after.club.find(player => player.number === 11)).toMatchObject({ starts: [true], nights: true });
  expect([after.crowns, after.lines?.map(({ text }) => text)]).toEqual([15, ["Winnings"]]);
});

it("brings one player back for a day, or for nothing after the yard", () => {
  const week = { ...payWages(friday(), paid), at: "4:week:2" };
  const swapped = swapShift(week, "p6");
  const free = swapShift(stories.yard.settle(week, "won"), "p6");
  expect([nights(swapped), swapped.days, nights(free), free.days, free.freeSwap]).toEqual([[7, 8, 11], ["Visit"], [7, 8, 11], [], undefined]);
  expect(swapShift(week, "p2")).toEqual(week);
});

it("finds a side for the yard when Ash is hurt and nobody was paid", () => {
  const empty = payWages(friday({ club: [{ ...ash, out: 1 }, ...squad.slice(1)] }), []);
  expect(stories.yard.drive(run, empty, 1).teams[0].players.map(player => player.playerName)).toEqual(["Dray", "Mrs Dray", "Young Dray", "Mrs Oakum"]);
});

it("lines Kit up for Crown when he was sent home", () => {
  const kits = (["sent", "signed"] as const).map(kit => opponentTeam(firstDivision.crown, friday({ flags: { kit } })).players.filter(player => player.playerName === "Kit").length);
  expect(kits).toEqual([1, 0]);
});

it("has a name and a portrait for everybody who speaks", () => {
  const club = friday({ flags: { kit: "sent" } });
  const said = [spareKey, otherSide, sameSeat(club), stories.yard.before(club), swapScene("Pip", 1)].flatMap(scene => scene.words);
  const actors = [...new Set(said.map(({ speaker }) => speaker))].filter(actor => actor !== me).sort((a, b) => a - b);
  expect(actors.map(actor => personName(actor))).toEqual(["Coach Venn", "Kit Venn", "The referee", "Alf · Kit man", "Ash", "Tallow", "Turvey", "Ida Venn", "Lug Bell", "Dot Farthing", "Mercy Scrip", "Len Suds", "Moss Pike"]);
  expect(actors.filter(actor => !existsSync("public" + expression(actor).src))).toEqual([]);
});
