import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Scene } from "../story";
import { entry } from "../squad";
import { interludes } from "./interludes";
import { fixtureTitle, leagueFixtures, type LeagueFixture } from "./league";

const alf = 12;
const ash = 14;

type Pending = "drive" | "week" | "choice" | "auction" | "ending";

type Step =
  | { kind: "scene"; title: string; scene: () => Scene }
  | { kind: "fixture"; title: string; fixture: LeagueFixture }
  | { kind: Pending; title: string };

const morning = "The morning after";

function morningAfter(): Scene {
  return {
    title: morning, task: "", answers: [],
    words: exchange(1, [me, ash, alf],
      [alf, "Number one goes up over the bar. Nobody wears it again.", { [ash]: "off", [alf]: "nod" }],
      [me, "Six years to get that shirt. One morning to lose it to a nail.", { [ash]: "off", [me]: "sink" }],
      [ash, "You left your coat on the bar last night. Nell nearly raffled it.", { [ash]: "lean" }],
      [me, "Are the names still in the lining?"],
      [ash, "Every one. Spring trials start tomorrow. Half the ward wants a shirt.", { [ash]: "fired" }],
      [alf, "Then I’ll want more nails.", { [alf]: "nod" }],
    ),
  };
}

function interlude(index: number): Step {
  const scene = entry(interludes, index);
  return { kind: "scene", title: scene.title, scene: () => scene };
}

const season = leagueFixtures.flatMap((fixture, i): Step[] => [
  interlude(i),
  { kind: "week", title: "Week " + String(fixture.round) },
  { kind: "fixture", title: fixtureTitle(fixture), fixture },
]);

const script: readonly Step[] = [
  { kind: "scene", title: morning, scene: morningAfter },
  ...season,
  { kind: "auction", title: "Lock Day" },
];

export function placed(two: ActTwo): ActTwo {
  const played = two.fixtures?.length ?? 0;
  const earliest = script.findIndex(step => step.kind === "fixture" && step.fixture.round === played) + 1;
  return two.step < earliest ? { ...two, step: earliest } : two;
}

export function nextStep(two: ActTwo) {
  return script[two.step];
}

export function comingFixture(two: ActTwo) {
  const step = script.slice(two.step).find(next => next.kind === "fixture");
  return step?.kind === "fixture" ? step.fixture : undefined;
}

export function stepTitle(two: ActTwo) {
  return "Act II · " + (nextStep(two)?.title ?? "To be continued");
}

export function advance(two: ActTwo): ActTwo {
  return { ...two, step: two.step + 1 };
}
