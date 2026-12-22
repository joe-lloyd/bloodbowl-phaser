import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { entry } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { lug, portraits } from "./portraits";
import { practice, side } from "./practice";
import type { StoryDrive } from "./stories";

const lane = 6;
const { ash, tam } = portraits;
const wall: readonly ClubPlayer["cast"][] = ["wick", "minn", "pip", "tam"];

function carriers({ club }: ActTwo) {
  const fit = club.filter(player => player.out === 0);
  const inside = fit.find(player => player.cast === "rook") ?? fit[0] ?? entry(club, 0);
  const others = fit.filter(player => player !== inside);
  const quick = wall.map(cast => others.find(player => player.cast === cast)).find(player => player !== undefined);
  return [inside, quick ?? others[0] ?? inside] as const;
}

function scene(words: Scene["words"]): Scene {
  return { title: "Foundry lane", words, task: "", answers: [] };
}

const results: Record<"won" | "lost", Line[]> = {
  won: [
    [lug, "Through the gap. I showed you the gap.", { [lug]: "startle" }],
    [ash, "You did say once.", { [ash]: "hop" }],
  ],
  lost: [
    [lug, "That’s the wall. It does that.", { [lug]: "nod" }],
    [ash, "Can we have a word with the wall?", { [ash]: "sink" }],
  ],
};

export const foundry: StoryDrive = {
  before: two => {
    const [inside, quick] = carriers(two);
    return scene(exchange(lane, [me, lug, ash],
      [lug, "Lug Bell. I captain the Riveters. That was my dad had your boy on his shoulders.", { [ash]: "off", [lug]: "nod" }],
      [ash, "Tell him thanks. The boy’s got both his crutches.", { [ash]: "nod" }],
      [lug, "He says your steps want shooting.", { [lug]: "lean" }],
      [me, "We’re building another way in."],
      [lug, "Saturday first. It’s our lane. Seven squares across, and the wall throws the ball back at you. I’ll show you once.", { [lug]: "nod" }],
      [ash, "Why would you show us?", { [ash]: "lean" }],
      [lug, "Dad’s coming. I’d like it to be a match. Three turns, my lads in the way. Who’s got the ball?", { [lug]: "lean" }, undefined, [
        { label: inside.name + " goes inside.", reaction: "Straight at me, then. Good.", tone: "nod" },
        { label: quick.name + " takes the rebound.", reaction: "Mind the window. It’s the foreman’s.", tone: "lean" },
      ]],
    ));
  },
  after: (_, outcome) => scene([
    ...exchange(lane, [me, lug, ash], ...results[outcome]),
    ...exchange(lane, [me, ash, tam],
      [ash, "You’re on the bench on Saturday, kid. That lane’s all elbows.", { [ash]: "lean" }],
      [tam, "I can see more from there anyway.", { [tam]: "nod" }],
    ),
  ]),
  drive: (run, two, call) => {
    const lead = entry(carriers(two), call);
    const rivals = side({ name: "Riveters", roster: R.ORC, players: ["Clamp", "Tongs", "Spike", "Vat"], colours: { primary: 0x2c_35_66, secondary: 0xe0_6a_24 } });
    return { ...practice(run, two, { lead, turns: 3, mates: 3, rivals, ground: "street" }), task: "Foundry lane · " + lead.name + " has the ball. Three turns to score." };
  },
  settle: two => two,
};
