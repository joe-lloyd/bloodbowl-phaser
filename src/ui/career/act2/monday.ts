import type { ActTwo } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { entry } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { goodsNames } from "./goods";
import { alf, bess, dot, ida, len, portraits, ref, turvey } from "./portraits";
import { pair, practice, side, turnout } from "./practice";
import { backToDays, nightShift } from "./rota";
import type { StoryDrive } from "./stories";

const [penny, basin] = [1, 2];
const { ash } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

function called(two: ActTwo) {
  const [first, second] = nightShift(two).filter(player => player.out === 0);
  const [fit, other] = pair(turnout(two).club, ["ash"], ["tam", "wick", "minn", "pip"]);
  return [first ?? fit, second ?? other] as const;
}

const signedOff: Record<"won" | "lost", Line[]> = {
  won: [[len, "That’s one off my list. I’ll cross it out in pen.", { [len]: "hop" }]],
  lost: [[len, "Never mind. I’ll do the shift myself till it’s their turn. I’ve got the arms for it.", { [len]: "nod" }]],
};

export const monday: StoryDrive = {
  before: two => {
    const [first, second] = called(two);
    return scene("Monday morning", exchange(basin, [me, turvey, ash],
      [turvey, "The key works. I’ve tried it four times.", { [ash]: "off", [turvey]: "hop" }],
      [me, "What’s all that on the goal line?", { [ash]: "off" }],
      [turvey, "Wet sheets. He never cancelled the laundry.", { [ash]: "off", [turvey]: "sink" }],
      [ash, "Get them up. There’s a line under there. I painted it.", { [ash]: "nod" }],
      [me, "Who’s that asleep on the steps?"],
      [ash, "Ours. Straight off the shift. Call one of them over, Coach. If we score in three turns, Len says he’ll let them off.", { [ash]: "lean" }, undefined, [
        { label: first.name + "!", reaction: "Mind the harp.", tone: "nod" },
        { label: second.name + "!", reaction: "One boot’s enough. Go on.", tone: "hop" },
      ]],
    ));
  },
  after: (_, outcome) => scene("Monday morning", exchange(basin, [me, len, ash], ...signedOff[outcome])),
  drive: (run, two, call) => {
    const { id } = entry(called(two), call);
    const awake = turnout(backToDays(two, id));
    const lead = entry(awake.club.filter(player => player.id === id), 0);
    const rivals = side({ name: "Penny regulars", roster: R.HUMAN, players: ["Chalk", "Grit", "Flint"], colours: { primary: 0x5a_3b_24, secondary: 0xe8_d5_a8 } });
    return { ...practice(run, awake, { lead, turns: 3, rivals, rules: { weather: "Pouring Rain" } }), task: "Monday morning · " + lead.name + " has the ball. Three turns to score." };
  },
  settle: (two, outcome, call = 0) => outcome === "won" ? backToDays(two, entry(called(two), call).id) : two,
};

const holders = {
  roof: "The Salt Witches are sat under our stand roof.",
  boots: "Lug’s got the boots. He says he was minding them.",
  treatment: "Moss Pike’s having her dinner off the treatment table.",
};

function whereItWent({ taken = [] }: ActTwo): Line[] {
  if (taken.length === 0) return [[ida, "It’s only the shirts, then. You saved the rest.", { [alf]: "off", [ida]: "nod" }]];
  return [
    ...taken.map((item): Line => [ida, holders[item], { [alf]: "off", [ida]: "lean" }]),
    [me, "Will they give " + (taken.length === 1 ? goodsNames[entry(taken, 0)].toLowerCase() : "them") + " back?", { [alf]: "off" }],
    [ida, "If you beat them. They all said that’s only fair. Or go and fetch it, a day each. Or pay the carter.", { [alf]: "off", [ida]: "nod" }],
  ];
}

export function idasBook(two: ActTwo) {
  return scene("Ida’s book", [
    ...exchange(penny, [me, ida, alf],
      [ida, "He gave me a number for everything he took. I made him sign for the numbers.", { [alf]: "off", [ida]: "nod" }],
      ...whereItWent(two),
      [alf, "I’ve got the shirts. I unpicked the names before the van went, and I kept the thread.", { [alf]: "nod" }],
    ),
    ...exchange(penny, [me, ref, dot],
      [ref, "I’ve put next season up outside. One game at home and one away, against any club that’ll sign.", { [dot]: "off", [ref]: "hop" }],
      [me, "Who’s signed?", { [dot]: "off" }],
      [ref, "It only went up at nine.", { [dot]: "off", [ref]: "sink" }],
      [dot, "He’s offered them all a share of his league, if they’ll stop with him. They’ve till Friday.", { [dot]: "lean" }],
    ),
    ...exchange(penny, [me, bess, alf],
      [bess, "Bess Nail. I’m at the cobbler’s. My master started these boots six years ago, and nobody came for them.", { [alf]: "off", [bess]: "nod" }],
      [me, "That’s my size.", { [alf]: "off", [me]: "startle" }],
      [alf, "I know. I gave him the size.", { [alf]: "sink" }],
      [bess, "I’ve only the soles to do.", { [bess]: "nod" }],
    ),
  ]);
}
