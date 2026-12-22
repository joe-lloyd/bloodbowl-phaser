import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Line, type Scene } from "../story";
import { bids, outbids } from "./bids";
import { alf, portraits, ref, turvey, venn, walter } from "./portraits";

const [penny, basin] = [1, 2];
const { ash } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

const sold: Line[] = [
  [venn, "They’re supporters! They’re meant to spend it on pies!", { [venn]: "startle" }],
  [venn, "You’ve still got to play on it. My Lamplighters, this afternoon. Let’s see you beaten on your own grass.", { [venn]: "lean" }],
  [me, "Mind the edge.", { [me]: "nod" }],
];

const unsold: Line[] = [
  [me, "Count them again.", { [me]: "lean" }],
  [ref, "I have. I’m sorry. I do it twice.", { [ref]: "sink" }],
  [venn, "Don’t look like that. You paid for most of it.", { [venn]: "nod" }],
];

export function auction(two: ActTwo) {
  const { ours, theirs } = bids(two);
  const won = outbids(two);
  const hammer: Line = won
    ? [ref, String(ours) + ", against " + String(theirs) + ". Sold, to Low Ward.", { [ref]: "hop" }]
    : [ref, String(theirs) + ", against " + String(ours) + ". Sold, to Coach Venn.", { [ref]: "sink" }];
  return scene("Lock Day", exchange(basin, [venn, ref, me],
    [ref, "Lot one. There is no lot two. The deed to the Basin, and all the lines on it.", { [ref]: "nod" }],
    [venn, String(theirs) + " crowns. Most of it was theirs. I’ve left the string on.", { [venn]: "lean" }],
    [ref, "And Low Ward?"],
    [me, String(two.crowns) + " in the tin.", { [me]: "sink" }],
    [venn, "Is that it? Is that the bid?", { [venn]: "hop" }],
    [ref, "It is not. There are " + String(two.supporters) + " people on the steps with a crown each. I’ve counted them twice.", { [ref]: "startle" }],
    hammer, ...(won ? sold : unsold),
  ));
}

const withUs: Line[] = [
  [walter, "I had a letter. Somebody wrote back. The shoulder’s much better.", { [venn]: "off", [walter]: "nod" }],
  [walter, "Nobody’s ever written back.", { [venn]: "off", [walter]: "sink" }],
  [venn, "You’re paid until Sunday! Get your boots on!", { [venn]: "lean" }],
  [walter, "I’ve returned it. It’s in an envelope. I’ve paid the postage.", { [walter]: "nod" }],
  [me, "We’ve only got a small shirt.", { [me]: "hop" }],
];

const withVenn: Line[] = [
  [walter, "The sack came home. I carried it.", { [venn]: "off", [walter]: "sink" }],
  [me, "I’m sorry about the post.", { [venn]: "off", [me]: "sink" }],
  [walter, "I’ve started one for you. I’ll finish it after the match. I’ll know what to put.", { [venn]: "off", [walter]: "nod" }],
  [venn, "Less writing. More falling on people.", { [venn]: "lean" }],
];

function paidThePost({ flags }: ActTwo) {
  return flags.post === "paid";
}

export function walterDecides(two: ActTwo) {
  return scene("Walter’s table", exchange(penny, [venn, walter, me], ...(paidThePost(two) ? withUs : withVenn)));
}

export function walterSigns(two: ActTwo): ActTwo {
  return { ...two, flags: { ...two.flags, walter: paidThePost(two) ? "us" : "them" } };
}

function finalWord({ fixtures = [] }: ActTwo) {
  const last = fixtures.at(-1);
  if (!last || last.us === last.them) return "Nobody won it. Nobody lost it either. That’s the Basin all over.";
  return last.us > last.them ? "You beat him on it, too. I’ll do the lines again. He’s smudged them." : "You lost on it. It’s yours to lose on now. That’s the difference.";
}

export function atTheGate(two: ActTwo) {
  return scene("The gate", [
    ...exchange(basin, [me, turvey, alf],
      [turvey, finalWord(two), { [alf]: "off", [turvey]: "nod" }],
      [me, "You said to ask you again.", { [alf]: "off", [me]: "lean" }],
      [turvey, "I did. You turned up, and you’re still here. Go on, then. You’re a club.", { [alf]: "off", [turvey]: "nod" }],
      [alf, "I’ve sewn a name for over the gate. I’ve never sewn a gate before.", { [alf]: "nod" }],
      [turvey, "It’s crooked."],
      [alf, "The gate’s crooked.", { [alf]: "lean" }],
    ),
    ...exchange(basin, [me, ash],
      [ash, "Can we get changed indoors now?", { [ash]: "hop" }],
      [me, "We can get changed wherever we like.", { [me]: "nod" }],
    ),
    ...exchange(penny, [venn, ref, me],
      [ref, "A notice from the league. The board has a new member.", { [venn]: "off", [ref]: "sink" }],
      [me, "Who?", { [venn]: "off", [me]: "startle" }],
      [ref, "I’ve got to give him my desk.", { [venn]: "off", [ref]: "sink" }],
      [venn, "You can keep the grass. I’ll be writing the rules about what happens on it.", { [venn]: "lean" }],
    ),
  ]);
}
