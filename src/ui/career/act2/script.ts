import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Scene } from "../story";

const alf = 12;
const ash = 14;

type Pending = "drive" | "week" | "fixture" | "choice" | "auction" | "ending";

type Step =
  | { kind: "scene"; title: string; scene: () => Scene }
  | { kind: Pending; title: string };

const morning = "The morning after";

function morningAfter(): Scene {
  return {
    title: morning, task: "", answers: [],
    words: exchange(1, [me, ash, alf],
      [alf, "Number one goes up over the bar. Nobody wears it again.", { [ash]: "off", [alf]: "nod" }],
      [me, "Six years to get that shirt. One morning to lose it to a nail.", { [ash]: "off", [me]: "sink" }],
      [ash, "You left your coat on the Cup last night. Nell nearly raffled it.", { [ash]: "lean" }],
      [me, "Are the names still in the lining?"],
      [ash, "Every one. Spring trials start tomorrow. Half the ward wants a shirt.", { [ash]: "fired" }],
      [alf, "Then I’ll want more nails.", { [alf]: "nod" }],
    ),
  };
}

const script: readonly Step[] = [
  { kind: "scene", title: morning, scene: morningAfter },
  { kind: "drive", title: "The spring trial" },
];

export function nextStep(two: ActTwo) {
  return script[two.step];
}

export function stepTitle(two: ActTwo) {
  return "Act II · " + (nextStep(two)?.title ?? "To be continued");
}

export function advance(two: ActTwo): ActTwo {
  return { ...two, step: two.step + 1 };
}
