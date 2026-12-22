import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Scene } from "../story";
import { entry } from "../squad";
import { interludes } from "./interludes";
import { fixtureTitle, leagueFixtures, type LeagueFixture } from "./league";
import { landlord, letter } from "./partOne";
import { alf, portraits } from "./portraits";
import { signTam, trialTitle } from "./trial";

const { ash } = portraits;

type Pending = "trial" | "week" | "choice" | "auction" | "ending";

type Step =
  | { kind: "scene"; title: string; scene: Scene }
  | { kind: "fixture"; title: string; fixture: LeagueFixture }
  | { kind: Pending; title: string };

const morningAfter: Scene = {
  title: "The morning after", task: "", answers: [],
  words: exchange(1, [me, ash, alf],
    [alf, "Number one goes up over the bar. Nobody wears it again.", { [ash]: "off", [alf]: "nod" }],
    [me, "Six years to get that shirt. One morning to lose it to a nail.", { [ash]: "off", [me]: "sink" }],
    [ash, "You left your coat on the bar last night. The Penny nearly raffled it.", { [ash]: "lean" }],
    [me, "Are the names still in the lining?"],
    [ash, "Every one. Spring trials start tomorrow. Half the ward wants a shirt.", { [ash]: "fired" }],
    [alf, "Then I’ll want more nails.", { [alf]: "nod" }],
  ),
};

function told(scene: Scene): Step {
  return { kind: "scene", title: scene.title, scene };
}

const season = leagueFixtures.flatMap((fixture, i): Step[] => [
  ...(i > 0 ? [told(entry(interludes, i - 1))] : []),
  { kind: "week", title: "Week " + String(fixture.round) },
  { kind: "fixture", title: fixtureTitle(fixture), fixture },
]);

const script: readonly Step[] = [
  told(morningAfter),
  { kind: "trial", title: trialTitle },
  told(letter),
  told(landlord),
  ...season,
  { kind: "auction", title: "Lock Day" },
];

const trialStep = script.findIndex(step => step.kind === "trial");

const stepsAddedWithTrial = 2;

function sinceTrial(saved: ActTwo): ActTwo {
  if (saved.flags.tam || saved.step <= trialStep) return saved;
  return signTam({ ...saved, step: saved.step + stepsAddedWithTrial });
}

export function placed(saved: ActTwo): ActTwo {
  const two = sinceTrial(saved);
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
  return "Act II · " + (nextStep(placed(two))?.title ?? "To be continued");
}

export function advance(two: ActTwo): ActTwo {
  return { ...two, step: two.step + 1 };
}
