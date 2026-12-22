import { RosterName as R } from "../../../types/Team";
import { entry } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { dot, lug, moss, orra, portraits, ref, turvey } from "./portraits";
import { pair, practice, side, turnout } from "./practice";
import type { StoryDrive } from "./stories";

const [basin, lane, docks] = [2, 6, 7];
const { ash, nell, tam } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

const learned: Record<"won" | "lost", Line[]> = {
  won: [[orra, "You kept it low. Mother’s put her stick down.", { [orra]: "hop" }]],
  lost: [[orra, "That one’s Gerald. He’s had a ball off everybody. He’s got a shelf.", { [orra]: "lean" }]],
};

export const gulls: StoryDrive = {
  before: two => {
    const [first, second] = pair(turnout(two).club, ["ash"], ["tam", "wick", "minn", "pip"]);
    return scene("Breakfast on the sand", exchange(docks, [me, dot, orra],
      [dot, "I’ve sold return tickets. Both ways. Nobody’s ever asked me for one before.", { [orra]: "off", [dot]: "hop" }],
      [orra, "Orra Fen. Salt Witches. We kick off at breakfast, so Mother’s home by tea.", { [orra]: "nod" }],
      [me, "Does she play?"],
      [orra, "She does the gulls. She’s got a stick. They go for anything you throw.", { [orra]: "lean" }],
      [orra, "Three turns before the crowd’s in, if you’d like to learn it. Who’s got the ball?", { [orra]: "nod" }, undefined, [
        { label: first.name + " has it.", reaction: "Hand it over, don’t throw it. That’s all I’ll say.", tone: "nod" },
        { label: second.name + " has it.", reaction: "Along the water, then. They don’t like wet feet.", tone: "lean" },
      ]],
    ));
  },
  after: (_, outcome) => scene("Breakfast on the sand", exchange(docks, [me, dot, orra], ...learned[outcome])),
  drive: (run, two, call) => {
    const lead = entry(pair(turnout(two).club, ["ash"], ["tam", "wick", "minn", "pip"]), call);
    const rivals = side({ name: "Salt Witches", roster: R.AMAZON, players: ["Brine", "Kelp", "Wrack", "Shingle"], colours: { primary: 0x1f_6f_9c, secondary: 0xf1_ee_e4 } });
    return { ...practice(run, turnout(two), { lead, turns: 3, mates: 3, rivals, ground: "beach", rules: { hazard: "seagulls" } }), task: "Breakfast on the sand · " + lead.name + " has the ball. Three turns to score. The gulls spoil passes." };
  },
  settle: two => two,
};

export const firstName = scene("The first name", exchange(docks, [me, ref, orra],
  [orra, "One at ours, one at yours. Where do I put my name?", { [ref]: "off", [orra]: "nod" }],
  [ref, "Anywhere. There’s nobody else’s.", { [ref]: "hop" }],
  [me, "What about Venn’s share?", { [me]: "lean" }],
  [orra, "Mother did the sum. Mercy takes hers out first. What’s left is a pie, between seven.", { [orra]: "lean" }],
  [orra, "I’ve sent it back. I kept the envelope. It’s a nice envelope."],
));

export const secondName = scene("After the hooter", exchange(lane, [me, dot, lug],
  [lug, "Home and away. I’ve signed. Dad’s signed as well. He’s not in the team, he just wanted to.", { [dot]: "off", [lug]: "nod" }],
  [lug, "He’d like to know if there’s room for his chair at yours. He’s off seats, since Crown.", { [dot]: "off", [lug]: "lean" }],
  [me, "Tell him the front.", { [dot]: "off", [me]: "nod" }],
  [dot, "I’ve got both bits of that season book, love. I’ve ironed them.", { [dot]: "lean" }],
  [lug, "What good’s that? It’s for Crown.", { [lug]: "startle" }],
  [dot, "It says ‘admit one’. It doesn’t say to what.", { [dot]: "nod" }],
));

export const theTin = scene("The way out", [
  ...exchange(basin, [me, nell, lug],
    [nell, "I said nobody pays to get in, so nobody did. I stood at the way out instead. With the tin.", { [lug]: "off", [nell]: "nod" }],
    [me, "Did anybody put anything in?", { [lug]: "off" }],
    [nell, "His dad was first. A whole crown. I said that’s too much. He said it was for the chair.", { [nell]: "lean" }],
    [lug, "He’s told everybody about that chair.", { [lug]: "sink" }],
  ),
  ...exchange(basin, [me, tam, lug],
    [tam, "I gave him my half. For the boat. I live here, so I don’t need to go back.", { [tam]: "nod" }],
    [lug, "He’s never going to use it. He’ll want it framed.", { [lug]: "lean" }],
  ),
  ...exchange(basin, [me, turvey, moss],
    [moss, "One at ours, one at yours. One at a time. That’s all I ever asked anybody.", { [turvey]: "off", [moss]: "nod" }],
    [turvey, "I’ve put a rail round the sluice. If you wanted a swim.", { [turvey]: "sink" }],
    [moss, "Is there water in it?", { [moss]: "lean" }],
    [turvey, "There can be.", { [turvey]: "nod" }],
  ),
  ...exchange(basin, [me, ref, ash],
    [ref, "The rest came in this morning. All of them. One club, one vote. I’ve had to get another pen.", { [ref]: "hop" }],
    [ash, "What’s he got left?", { [ash]: "lean" }],
    [ref, "A league. It’s got one club in it.", { [ref]: "nod" }],
  ),
]);
