import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Line, type Scene } from "../story";
import { buried } from "./lost";
import { alf, hester, lug, portraits, ref, turvey, venn, walter } from "./portraits";

const [penny, basin, pitch] = [1, 2, 3];
const { ash, tam } = portraits;
const together = new Intl.ListFormat("en-GB", { type: "conjunction" });

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

function stones(two: ActTwo): Line[] {
  const names = buried(two);
  return names.length > 0 ? [
    [turvey, together.format(names) + ". Read them out while I cut them. I’ll not spell a name I haven’t heard.", { [turvey]: "nod" }],
    [alf, "They were in the lining. They’ve been warm enough. They can have a view now.", { [alf]: "sink" }],
  ] : [
    [alf, "There’s nobody to put on it. Seven flowers, then. Same as the coat.", { [alf]: "nod" }],
    [turvey, "Leave room.", { [turvey]: "sink" }],
    [alf, "I always leave room.", { [alf]: "nod" }],
  ];
}

export function passed(two: ActTwo) {
  return scene("The wall", [
    ...exchange(basin, [hester, turvey, me],
      [hester, "You’ve passed. Two ways in, two ways out, and I’ve only died the once.", { [turvey]: "off", [hester]: "nod" }],
      [me, "Those letters. Where were they?", { [turvey]: "off", [me]: "lean" }],
      [turvey, "Behind the clock. I thought if I didn’t read them you’d all have one more season.", { [turvey]: "sink" }],
      [hester, "It’s a good clock.", { [hester]: "nod" }],
    ),
    ...exchange(basin, [me, turvey, alf],
      [alf, "There’s a bare wall by the new gate. He’s got a chisel. I’ve got a list.", { [alf]: "nod" }],
      ...stones(two),
    ),
  ]);
}

const withUs: Line[] = [
  [walter, "I believe I’m yours for one more. I’ve written it on my cuff.", { [hester]: "off", [walter]: "nod" }],
  [me, "Lamplighters’ ground. It’s going to rain.", { [hester]: "off" }],
  [walter, "I’ve brought the second-best dressing gown. Miss Inch, might I try your stretcher?", { [walter]: "lean" }],
  [hester, "It took four of them. It turned.", { [hester]: "startle" }],
];

const withVenn: Line[] = [
  [walter, "I’m on the other side, I’m afraid. One more booking. I did want to say it in person.", { [hester]: "off", [walter]: "sink" }],
  [me, "You could have written.", { [hester]: "off", [me]: "nod" }],
  [walter, "I have. It’s in the post. Miss Inch, might I try your stretcher? In case I need one. Or somebody does.", { [walter]: "lean" }],
  [hester, "It took four of them. It turned.", { [hester]: "startle" }],
];

export function booking({ flags }: ActTwo) {
  return scene("One more booking", exchange(basin, [hester, walter, me], ...(flags.walter === "us" ? withUs : withVenn)));
}

export const up = scene("Up", [
  ...exchange(pitch, [me, ref, ash],
    [ref, "I’ve got us in the tradesmen’s yard. You could hear it from the pitch, I hope.", { [ref]: "nod" }],
    [ash, "I could hear a milk float.", { [ash]: "hop" }],
    [ref, "It’s promotion. I’ve counted it twice, and then I went and stood on my own for a bit.", { [ref]: "hop" }],
  ),
  ...exchange(basin, [me, lug, alf],
    [alf, "That board. ‘Second Division.’ Give me a hand down with it.", { [lug]: "off", [alf]: "nod" }],
    [alf, "There. I did the other side in the spring.", { [lug]: "off", [alf]: "hop" }],
    [lug, "Dad’s first through your gate. That boy’s holding it for him. He won’t let anybody else.", { [lug]: "nod" }],
  ),
  ...exchange(basin, [venn, ash, me],
    [venn, "That gate’s for the away support!", { [venn]: "startle" }],
    [ash, "There’s a milk float in it.", { [ash]: "nod" }],
    [venn, "Enjoy it. The First Division has terms. Every ground lends the league its pitch on matchdays. There’s a copy for every captain.", { [venn]: "lean" }],
    [ash, "It says there’s a spare key. Who’s got the spare key?", { [ash]: "quiet" }],
  ),
  ...exchange(penny, [me, ref, tam],
    [ref, "He’s bought the league. All the shares. This afternoon.", { [tam]: "off", [ref]: "sink" }],
    [me, "He hasn’t got that sort of money.", { [tam]: "off", [me]: "startle" }],
    [ref, "No. Somebody else signed the cheque.", { [tam]: "off", [ref]: "nod" }],
    [tam, "I thought we’d won.", { [tam]: "sink" }],
    [me, "We have. That’s why he’s spending."],
  ),
]);
