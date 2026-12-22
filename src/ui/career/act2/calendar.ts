import { fixtureTitle, leagueFixtures, type LeagueFixture } from "./league";
import type { Scene } from "../story";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { entered, line } from "./quirks";
import { idaDeal } from "./ledger";
import { interludes } from "./interludes";
import { landlord, letter, morningAfter } from "./partOne";
import { bakery } from "./partTwo";

export type StoryKey = "trial" | "basin";
export type OfferTo = "brass" | "recruit";

interface Told {
  kind: "scene";
  scene: Scene;
  then?: (two: ActTwo) => ActTwo;
}

type Step = { id: string; title: string } & (
  | Told
  | { kind: "drive"; story: StoryKey }
  | { kind: "offer"; to: OfferTo }
  | { kind: "fixture"; fixture: LeagueFixture }
  | { kind: "week" | "auction" }
);

function told(id: string, scene: Scene, then?: Told["then"]): Step {
  return { id, kind: "scene", title: scene.title, scene, ...(then && { then }) };
}

export function sponsored(two: ActTwo) {
  return entered(two, [line("Ida’s name on the shirts", idaDeal)]);
}

const eves: Partial<Record<number, Step>> = { 1: told("ida", bakery, sponsored) };

const openings: Partial<Record<number, Step[]>> = {
  2: [{ id: "basin", kind: "drive", title: "The Basin", story: "basin" }],
  3: [{ id: "brass-offer", kind: "offer", title: "A sure thing", to: "brass" }],
  4: [{ id: "recruit-offer", kind: "offer", title: "Folded once", to: "recruit" }, told("halfway", interludes.halfway)],
  5: [told("walk-back", interludes.walkBack)],
  6: [told("studs", interludes.studs)],
  7: [told("one-more", interludes.oneMore)],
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

export const calendar: readonly Step[] = [
  told("morning", morningAfter),
  { id: "trial", kind: "drive", title: "The spring trial", story: "trial" },
  told("letter", letter),
  told("landlord", landlord),
  ...leagueFixtures.flatMap(fixture => round(fixture)),
  { id: "lock-day", kind: "auction", title: "Lock Day" },
];

const betweenRounds = ["basin", "brass-offer", "halfway", "walk-back", "studs", "one-more"];

export const unnamedCalendar: readonly string[] = [
  "morning", "trial", "letter", "landlord", "week:1", "fixture:1",
  ...betweenRounds.flatMap((opening, i) => [opening, "week:" + String(i + 2), "fixture:" + String(i + 2)]),
  "lock-day",
];
