import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Scene } from "../story";
import { entry } from "../squad";
import { minimumSide } from "./ledger";
import { alf } from "./portraits";
import { available } from "./quirks";

type Shortage = Pick<ActTwo, "club" | "fixtures">;

const alfsNames = ["Dray", "Oakum", "Peg", "Tully", "Mop", "Bodge", "Skep", "Crumb", "Doss", "Flan"];
const counted = ["nobody", "one", "two", "three", "four", "five", "six"];
const together = new Intl.ListFormat("en-GB", { type: "conjunction" });
const changingRoom = 5;

function fit(two: Shortage) {
  return available(two).length;
}

export function standIns(two: Shortage) {
  const first = (two.fixtures ?? []).length * 3;
  return Array.from({ length: Math.max(0, minimumSide - fit(two)) }, (_, i) => entry(alfsNames, (first + i) % alfsNames.length));
}

export function alfsList(two: Shortage): Scene {
  return {
    title: "Alf’s list", task: "", answers: [],
    words: exchange(changingRoom, [me, alf],
      [alf, "I’ve counted twice. We’ve got " + entry(counted, fit(two)) + " fit to play.", { [alf]: "lean" }],
      [me, "The league wants seven.", { [me]: "sink" }],
      [alf, "I’ve got a list. I always keep a list.", { [alf]: "nod" }],
      [alf, together.format(standIns(two)) + " will turn out for one match. No charge. They’ve never trained with us, so don’t count on a re-roll reaching them.", { [alf]: "lean" }],
      [me, "Do they know the rules?"],
      [alf, "They know where the pies are.", { [alf]: "nod" }],
    ),
  };
}
