import type { ActTwo } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { entry } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { dot, ida, len, lug, portraits, ref } from "./portraits";
import { pair, practice, side, turnout } from "./practice";
import type { StoryDrive } from "./stories";

const [penny, pitch, market] = [1, 3, 4];
const { ash, kit } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

function carriers(two: ActTwo) {
  return pair(turnout(two).club, ["ash"], ["tam", "wick", "minn", "pip"]);
}

const delivered: Record<"won" | "lost", Line[]> = {
  won: [
    [len, "That’s clean, that is. I could cry. It’s mostly the soap.", { [len]: "hop" }],
    [len, "One swap, any week you like. Come and tell me who.", { [len]: "nod" }],
  ],
  lost: [
    [len, "That’ll have to go round again. Don’t worry. Everything does.", { [len]: "sink" }],
    [len, "Come and see me in the week. I can still move a name. I’ll need you to ask for it properly.", { [len]: "nod" }],
  ],
};

export const yard: StoryDrive = {
  before: two => {
    const [first, second] = carriers(two);
    return scene("The wash-house yard", exchange(market, [me, len, ash],
      [len, "Len Suds. Foreman. I’d shake your hand, but you’d get a rash.", { [ash]: "off", [len]: "nod" }],
      [me, "I’ve come about the night shift.", { [ash]: "off" }],
      [len, "I’ve a wife on it, and a baby nearly walking. I’d like us both to see that.", { [ash]: "off", [len]: "sink" }],
      [len, "The cart goes at six. There’s one bundle not on it. The old hands are in the way, and they don’t look round.", { [ash]: "off", [len]: "lean" }],
      [me, "Can’t you ask them to move?", { [ash]: "off" }],
      [len, "They’re dead. They’re very good workers.", { [ash]: "off", [len]: "nod" }],
      [len, "Three turns to get it to the cart, in this rain, and I’ll find you a swap for nothing. Who’s carrying?", { [len]: "lean" }, undefined, [
        { label: first.name + " carries it.", reaction: "Hold it high. It’s somebody’s wedding.", tone: "nod" },
        { label: second.name + " carries it.", reaction: "Round the side, then. Mind the mangle.", tone: "lean" },
      ]],
    ));
  },
  after: (_, outcome) => scene("The wash-house yard", exchange(market, [me, len, ash], ...delivered[outcome])),
  drive: (run, two, call) => {
    const lead = entry(carriers(two), call);
    const rivals = side({ name: "The old hands", roster: R.SHAMBLING_UNDEAD, players: ["Tuesday", "March", "Cuffs", "Starch"], colours: { primary: 0xd9_d4_c8, secondary: 0xa3_2b_2b } });
    return { ...practice(run, turnout(two), { lead, turns: 3, mates: 3, rivals, ground: "gutter-street", rules: { weather: "Sudden Downpour" } }), task: "The wash-house yard · " + lead.name + " has the bundle. Three turns to score." };
  },
  settle: (two, outcome) => outcome === "won" ? { ...two, freeSwap: true } : two,
};

const kitsWeek: Record<"signed" | "sent", Line[]> = {
  signed: [
    [ida, "Who’s had my bread sacks?", { [ida]: "lean" }],
    [kit, "Me. I’ve been taking the boots home in them. I put the names on the outside."],
    [ida, "They smell of feet."],
    [kit, "The boots smell of bread. Everybody’s been very nice about it.", { [kit]: "nod" }],
  ],
  sent: [
    [kit, "That’s my pay from Crown. It’s for whoever’s on nights.", { [kit]: "quiet" }],
    [me, "You’ve just played against us.", { [me]: "startle" }],
    [kit, "I know. I was on your left. Don’t say it’s from me. Say you found it."],
    [ida, "I’ll say it was in the bread. People believe anything about bread.", { [ida]: "nod" }],
  ],
};

export function sameSeat({ flags }: ActTwo) {
  return scene("The same seat", [
    ...exchange(pitch, [me, dot, ref],
      [dot, "He’s sent me a bill for the queue.", { [ref]: "off", [dot]: "nod" }],
      [me, "What queue?", { [ref]: "off" }],
      [ref, "He sold every seat twice. They couldn’t all sit down, so they stood outside. He says that’s parking.", { [ref]: "sink" }],
    ),
    ...exchange(pitch, [me, lug, dot],
      [lug, "Dad’s had that seat eleven years. There was a fellow in it with the same number on his ticket.", { [dot]: "off", [lug]: "sink" }],
      [me, "What did they do?", { [dot]: "off" }],
      [lug, "Took a half each. Dad had the second. All the scoring was in the first.", { [dot]: "off" }],
      [lug, "So that’s his season book, and that’s it torn in two.", { [dot]: "startle", [lug]: "nod" }],
      [dot, "I’ll have both bits, love. He’ll want it back.", { [dot]: "lean" }],
    ),
    ...(flags.kit ? exchange(penny, [me, ida, kit], ...kitsWeek[flags.kit]) : []),
  ]);
}
