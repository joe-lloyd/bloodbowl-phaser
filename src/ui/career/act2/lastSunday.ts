import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Line, type Scene } from "../story";
import type { Choice } from "./choices";
import { rescues } from "./cup";
import { alf, dot, ida, len, lug, moss, portraits, ref, tallow, turvey, venn, walter } from "./portraits";

const [basin, pitch, ward] = [2, 3, 6];
const { ash } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

export const homeSides = scene("Four home sides", [
  ...exchange(pitch, [venn, ref, me],
    [ref, "Every club’s to have a last home game. There are four of them, and there’s one Sunday left.", { [ref]: "sink" }],
    [venn, "Put them all on it. Four home sides. Everybody’s happy.", { [venn]: "nod" }],
    [me, "All at once?", { [me]: "startle" }],
    [ref, "It’s allowed. It’s called a Deathbowl. There are two balls, and you count points. Nobody’s ever enjoyed one.", { [ref]: "sink" }],
    [ref, "The purse goes on the table before the draw this time. I’m going to stand next to it.", { [ref]: "nod" }],
  ),
  ...exchange(pitch, [me, lug, moss],
    [moss, "I wanted you one at a time.", { [moss]: "sink" }],
    [lug, "There’s three of us now. Take a number.", { [lug]: "lean" }],
    [moss, "I’ve got a number. It’s one.", { [moss]: "nod" }],
  ),
  ...exchange(pitch, [me, walter, ash],
    [walter, "I’m told I’m not allowed on. So I’ve bought a ticket, and I’m going to sit down.", { [ash]: "off", [walter]: "nod" }],
    [me, "Which end?", { [ash]: "off" }],
    [walter, "There are four. I shall be able to see Captain Ash from all of them.", { [walter]: "lean" }],
    [ash, "Don’t wave.", { [ash]: "nod" }],
    [walter, "I’ve planned a wave.", { [walter]: "sink" }],
  ),
]);

const verdicts = [
  "First. I’ve not had to write a first before. I had to ask how it’s spelt.",
  "Second. Out of four. Mr Venn says that’s middle. It isn’t. I counted.",
  "Third. There was a fellow behind you. I always look.",
  "Fourth. It’s a very clear slip. There’s no arguing with it.",
];

function worth(two: ActTwo): string {
  const saves = rescues(two);
  if (saves === 0) return "It’s worth nothing. I’ve written it out anyway. You should have the paper.";
  return "It’s worth " + (saves === 1 ? "one thing" : String(saves) + " things") + ", with your wage chits. You choose. I’ll load round it.";
}

export function placingSlip(two: ActTwo) {
  return scene("The placing slip", exchange(basin, [me, tallow, ash],
    [tallow, verdicts[(two.cup?.place ?? 4) - 1] ?? "", { [ash]: "off", [tallow]: "nod" }],
    [me, "What’s it for?", { [ash]: "off" }],
    [tallow, "The van. It’s backed up to your treatment room. Storage, against the bill. This says what I’ve to leave behind.", { [ash]: "off", [tallow]: "sink" }],
    [tallow, worth(two), { [ash]: "off" }],
    [ash, "The shirts?", { [ash]: "quiet" }],
    [tallow, "Those go whatever it says. They’ve numbers on. He likes things with numbers on.", { [tallow]: "sink" }],
    [ash, "Fold them, then."],
  ));
}

function socks({ taken = [] }: ActTwo): Line[] {
  const gone = taken.includes("boots");
  return [[ida, gone ? "They can stand on my trays. It’s only rye." : "Alf’s got the boot chest open. He’s doing them by size. He knows everybody’s size.", { [ida]: "nod" }]];
}

export const theName: Choice = {
  ask: () => scene("The name", exchange(pitch, [venn, me, ash],
    [venn, "Every shirt back. Every debt paid. The tables out of your ground by tonight.", { [ash]: "off", [venn]: "nod" }],
    [me, "What for?", { [ash]: "off", [me]: "lean" }],
    [venn, "The name. Low Ward. People like it. I can’t think why, but I can sell it.", { [ash]: "off", [venn]: "lean" }],
    [ash, "Coach. Before you say anything, go and look outside.", { [ash]: "quiet" }, undefined, [
      { label: "I’ll look.", reaction: "Bring a coat. It’s started snowing.", tone: "nod" },
      { label: "It isn’t mine to sell.", reaction: "No. It’s theirs. They’re outside.", tone: "nod" },
    ]],
  )),
  answer: two => scene("Outside", [
    ...exchange(ward, [me, len, ida],
      [len, "That’s the whole shift. They’ve come straight here. They’re in their socks.", { [ida]: "off", [len]: "nod" }],
      [me, "Where are their boots?", { [ida]: "off", [me]: "startle" }],
      [len, "In a van.", { [ida]: "off", [len]: "sink" }],
      ...socks(two),
    ),
    ...exchange(ward, [venn, ref, ash],
      [venn, "That’s a no, is it? Clerk. Next year’s list. Low Ward. Strike it out.", { [ash]: "off", [venn]: "lean" }],
      [ref, "It says I’ve to press hard.", { [ash]: "off", [ref]: "sink" }],
      [ash, "Does it say we can’t play?", { [ash]: "lean" }],
      [ref, "It says you’re not in the league. It doesn’t mention the street.", { [ref]: "hop" }],
    ),
    ...exchange(ward, [me, turvey, ash],
      [turvey, "I’ve locked the Basin. From this side. He’s got the ground, and we’ve got everything else.", { [turvey]: "nod" }],
      [ash, "Who’s got a ball?", { [ash]: "fired" }],
    ),
  ]),
  settle: two => two,
};

export const headcount = scene("Counting", [
  ...exchange(ward, [me, turvey, dot],
    [me, "How many turned up?", { [dot]: "off" }],
    [turvey, "I’ve counted the players. I’m still on the people.", { [dot]: "off", [turvey]: "nod" }],
    [dot, "I’ve run out of tickets. I’ve had to start the other roll.", { [dot]: "hop" }],
    [me, "What did you charge them?"],
    [dot, "I said they could owe me.", { [dot]: "nod" }],
  ),
  ...exchange(ward, [me, ref, ash],
    [ref, "Your copy of the ground agreement. I’m supposed to post it. I thought I’d walk.", { [ash]: "off", [ref]: "nod" }],
    [ash, "It says his last Sunday’s this one. It ends at midnight.", { [ash]: "lean" }],
    [me, "What’ve you drawn on the back?", { [ref]: "off" }],
    [ash, "Seven arrows. They’re clubs. I’m going to ask them all for a game.", { [ref]: "off", [ash]: "nod" }],
  ),
  ...exchange(ward, [me, alf],
    [alf, "Where do you want the bench?", { [alf]: "nod" }],
    [me, "Leave it there. We’ll be back."],
    [alf, "I meant tonight. Tam’s asleep on it.", { [alf]: "sink" }],
  ),
]);
