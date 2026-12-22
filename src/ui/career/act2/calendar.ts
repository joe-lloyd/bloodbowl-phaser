import { booking, passed, up } from "./actThreeFinal";
import { otherSide, spareKey } from "./actFourOpening";
import { cupTitle } from "./cup";
import { headcount, homeSides, placingSlip } from "./lastSunday";
import { sameSeat } from "./washHouse";
import { crush, firstHome } from "./actThreeOpening";
import { basinFinal, firstDivision, fixtureTitle, leagueFixtures, promotionRound, returnGames, shieldFinal, type LeagueFixture } from "./league";
import type { Scene } from "../story";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { entered, line } from "./quirks";
import { idaDeal } from "./ledger";
import { atTheGate, walterDecides, walterSigns } from "./partFour";
import { landlord, letter, morningAfter } from "./partOne";
import { foundOut, oneMore, underTheLamps } from "./partThree";
import { bakery } from "./partTwo";
import { idasBook } from "./monday";
import { firstName, secondName, theTin } from "./returnGames";
import { nightShift } from "./rota";
import { seasonSteps } from "./seasons";
import { fullTime, seventhName, spring } from "./seventhName";
import { count, gateHung, hangTheGate, qualified, winger } from "./secondGate";
import { landing } from "./visitors";

export type StoryKey = "trial" | "basin" | "foundry" | "towpath" | "yard" | "pavement" | "monday" | "gulls";
export type ChoiceKey = "brass" | "recruit" | "post" | "debt" | "kit" | "inspector" | "ferry" | "name" | "sheet";

interface Told {
  kind: "scene";
  scene: (two: ActTwo) => Scene;
  then?: (two: ActTwo) => ActTwo;
}

type Step = { id: string; title: string; skip?: (two: ActTwo) => boolean } & (
  | Told
  | { kind: "drive"; story: StoryKey }
  | { kind: "choice"; choice: ChoiceKey }
  | { kind: "fixture"; fixture: LeagueFixture }
  | { kind: "week" | "auction" | "wages" | "cup" | "van" | "shift" | "homecoming" | "ending" }
);

function told(id: string, scene: Scene, then?: Told["then"]): Step {
  return { id, kind: "scene", title: scene.title, scene: () => scene, ...(then && { then }) };
}

function asked(id: string, title: string, choice: ChoiceKey): Step {
  return { id, title, kind: "choice", choice };
}

export function sponsored(two: ActTwo) {
  return entered(two, [line("Ida’s name on the shirts", idaDeal)]);
}

const eves: Partial<Record<number, Step>> = { 1: told("ida", bakery, sponsored), 5: asked("pip-debt", "Pip’s book", "debt") };

const openings: Partial<Record<number, Step[]>> = {
  2: [{ id: "basin", kind: "drive", title: "The Basin", story: "basin" }],
  3: [asked("brass-offer", "A sure thing", "brass")],
  4: [asked("recruit-offer", "Folded once", "recruit"), { id: "halfway", kind: "scene", title: "Under the lamps", scene: underTheLamps }],
  5: [asked("walk-back", "Postage due", "post")],
  6: [asked("studs", "At the door", "kit")],
  7: [{ id: "one-more", kind: "scene", title: "One more", scene: oneMore, then: foundOut }],
};

function round(fixture: LeagueFixture): Step[] {
  const { round: n } = fixture;
  const eve = eves[n];
  return [
    ...(openings[n] ?? []),
    { id: "week:" + String(n), kind: "week", title: "Week " + String(n) },
    ...(eve ? [eve] : []),
    { id: "fixture:" + String(n), kind: "fixture", title: fixtureTitle(fixture), fixture },
  ];
}

const { steps, foundry: lane, flats, inkWorks, eliminator, final: promotion } = promotionRound;

const { kilnMen, crown: crownGame, riveters: rain } = firstDivision;
const { sand, lane: byHooter, basin: atBasin } = returnGames;

export const calendar: readonly Step[] = [
  told("morning", morningAfter),
  { id: "trial", kind: "drive", title: "The spring trial", story: "trial" },
  told("letter", letter),
  told("landlord", landlord),
  ...leagueFixtures.flatMap(fixture => round(fixture)),
  { id: "lock-day", kind: "auction", title: "Lock Day" },
  { id: "walter", kind: "scene", title: "Walter’s table", scene: walterDecides, then: walterSigns },
  { id: "final", kind: "fixture", title: fixtureTitle(basinFinal), fixture: basinFinal },
  { id: "gate", kind: "scene", title: "The gate", scene: atTheGate },
  { id: "act-two-over", kind: "ending", title: "Season record" },
  told("3:home", firstHome),
  { id: "3:week:1", kind: "week", title: "Week 1" },
  { id: "3:fixture:1", kind: "fixture", title: fixtureTitle(steps), fixture: steps },
  told("3:crush", crush),
  asked("3:inspector", "The inspector", "inspector"),
  { id: "3:week:2", kind: "week", title: "Week 2" },
  { id: "3:foundry", kind: "drive", title: "Foundry lane", story: "foundry" },
  { id: "3:fixture:2", kind: "fixture", title: fixtureTitle(lane), fixture: lane },
  asked("3:ferry", "The last ferry", "ferry"),
  { id: "3:week:3", kind: "week", title: "Week 3" },
  { id: "3:fixture:3", kind: "fixture", title: fixtureTitle(flats), fixture: flats },
  told("3:landing", landing),
  { id: "3:towpath", kind: "drive", title: "The towpath", story: "towpath" },
  { id: "3:week:4", kind: "week", title: "Week 4" },
  { id: "3:winger", kind: "scene", title: "A shirt over", scene: winger },
  { id: "3:fixture:4", kind: "fixture", title: fixtureTitle(inkWorks), fixture: inkWorks },
  { id: "3:hung", kind: "scene", title: "After the shift", scene: hangTheGate, then: gateHung },
  { id: "3:count", kind: "scene", title: "The count", scene: count },
  { id: "3:week:5", kind: "week", title: "Week 5" },
  { id: "3:eliminator", kind: "fixture", title: fixtureTitle(eliminator), fixture: eliminator, skip: qualified },
  { id: "3:passed", kind: "scene", title: "The wall", scene: passed },
  { id: "3:week:6", kind: "week", title: "Week 6" },
  { id: "3:booking", kind: "scene", title: "One more booking", scene: booking },
  { id: "3:final", kind: "fixture", title: fixtureTitle(promotion), fixture: promotion },
  told("3:up", up),
  { id: "act-three-over", kind: "ending", title: "Promoted" },
  told("4:key", spareKey),
  { id: "4:week:1", kind: "week", title: "Week 1" },
  { id: "4:fixture:1", kind: "fixture", title: fixtureTitle(kilnMen), fixture: kilnMen },
  told("4:book", otherSide),
  { id: "4:wages", kind: "wages", title: "Friday" },
  { id: "4:yard", kind: "drive", title: "The wash-house yard", story: "yard" },
  { id: "4:week:2", kind: "week", title: "Week 2" },
  { id: "4:fixture:2", kind: "fixture", title: fixtureTitle(crownGame), fixture: crownGame },
  { id: "4:seat", kind: "scene", title: "The same seat", scene: sameSeat },
  { id: "4:week:3", kind: "week", title: "Week 3" },
  { id: "4:fixture:3", kind: "fixture", title: fixtureTitle(rain), fixture: rain },
  told("4:draw", homeSides),
  { id: "4:week:4", kind: "week", title: "Week 4" },
  { id: "4:cup", kind: "cup", title: cupTitle },
  { id: "4:slip", kind: "scene", title: "The placing slip", scene: placingSlip },
  { id: "4:van", kind: "van", title: "The van" },
  { id: "4:shift", kind: "shift", title: "The closing shift" },
  asked("4:name", "The name", "name"),
  { id: "4:pavement", kind: "drive", title: "The pavement", story: "pavement" },
  told("4:count", headcount),
  { id: "act-four-over", kind: "ending", title: "Struck off" },
  { id: "5:monday", kind: "drive", title: "Monday morning", story: "monday" },
  { id: "5:book", kind: "scene", title: "Ida’s book", scene: idasBook },
  { id: "5:first", kind: "homecoming", title: "Who comes back first?", skip: two => nightShift(two).length === 0 },
  { id: "5:week:1", kind: "week", title: "Week 1" },
  { id: "5:gulls", kind: "drive", title: "Breakfast on the sand", story: "gulls" },
  { id: "5:fixture:1", kind: "fixture", title: fixtureTitle(sand), fixture: sand },
  told("5:orra", firstName),
  { id: "5:week:2", kind: "week", title: "Week 2" },
  { id: "5:fixture:2", kind: "fixture", title: fixtureTitle(byHooter), fixture: byHooter },
  told("5:lug", secondName),
  { id: "5:week:3", kind: "week", title: "Week 3" },
  { id: "5:fixture:3", kind: "fixture", title: fixtureTitle(atBasin), fixture: atBasin },
  told("5:tin", theTin),
  { id: "5:seventh", kind: "scene", title: "The seventh name", scene: seventhName },
  { id: "5:week:4", kind: "week", title: "Week 4" },
  asked("5:sheet", "The last team sheet", "sheet"),
  { id: "5:final", kind: "fixture", title: fixtureTitle(shieldFinal), fixture: shieldFinal },
  told("5:whistle", fullTime),
  told("5:spring", spring),
  { id: "act-five-over", kind: "ending", title: "The last page" },
  ...seasonSteps,
  { id: "6:over", kind: "ending", title: "Season over" },
];

const betweenRounds = ["basin", "brass-offer", "halfway", "walk-back", "studs", "one-more"];

export const unnamedCalendar: readonly string[] = [
  "morning", "trial", "letter", "landlord", "week:1", "fixture:1",
  ...betweenRounds.flatMap((opening, i) => [opening, "week:" + String(i + 2), "fixture:" + String(i + 2)]),
  "lock-day",
];
