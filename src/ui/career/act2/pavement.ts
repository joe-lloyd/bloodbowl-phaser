import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { entry, recruit } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { dot, portraits } from "./portraits";
import { pair, practice, side } from "./practice";
import { onDays } from "./quirks";
import type { StoryDrive } from "./stories";

const ward = 6;
const { ash } = portraits;
const mates = 3;
const crowd = ["Mrs Dray", "Dray", "Young Dray", "Mrs Oakum"].map((name, i): ClubPlayer => ({
  id: "crowd:" + String(i), name, number: 13 + i, roster: R.HUMAN, position: recruit(R.HUMAN).positionName, spp: 0, advancements: 0, skills: [], promoted: false, out: 0,
}));

function scene(words: Scene["words"]): Scene {
  return { title: "The pavement", words, task: "", answers: [] };
}

function earlyTurn(two: ActTwo): ActTwo {
  const here = two.club.filter(player => onDays(player));
  const spare = crowd.filter(({ number }) => here.every(player => player.number !== number));
  return { ...two, club: [...here, ...spare.slice(0, Math.max(0, mates + 1 - here.length))] };
}

const whistle: Record<"won" | "lost", Line[]> = {
  won: [
    [dot, "That’s ours. I’ll stand anybody a boat for that. First one out in the spring, and no charge.", { [dot]: "hop" }],
    [ash, "I’ll hold you to it.", { [ash]: "nod" }],
  ],
  lost: [
    [dot, "They can have the ball, love. Look at the street.", { [dot]: "nod" }],
    [ash, "I am looking.", { [ash]: "quiet" }],
  ],
};

export const pavement: StoryDrive = {
  before: two => {
    const [first, second] = pair(earlyTurn(two).club, ["ash"], ["tam", "wick", "minn", "pip"]);
    return scene(exchange(ward, [me, dot, ash],
      [dot, "They’ve taken their shoes off. The ones who’ve got shoes. That’s your touchline.", { [ash]: "off", [dot]: "nod" }],
      [me, "Who’ve we got?", { [ash]: "off" }],
      [ash, "Whoever made the early turn. And whoever’s nearest.", { [ash]: "nod" }],
      [ash, "He’s sent stewards to move us on. Two turns. Score, or don’t let them have it. Who’s got the ball?", { [ash]: "fired" }, undefined, [
        { label: first.name + " has it.", reaction: "Mind the snow. It’s been stood on.", tone: "nod" },
        { label: second.name + " has it.", reaction: "Stay by the shoes, then. They’ll shout.", tone: "lean" },
      ]],
    ));
  },
  after: (_, outcome) => scene(exchange(ward, [me, dot, ash], ...whistle[outcome])),
  drive: (run, two, call) => {
    const out = earlyTurn(two);
    const lead = entry(pair(out.club, ["ash"], ["tam", "wick", "minn", "pip"]), call);
    const rivals = side({ name: "Venn’s stewards", roster: R.HUMAN, players: ["Tabard", "Clipboard", "Lanyard", "Rope"], colours: { primary: 0xb8_24_2c, secondary: 0xf3_ee_e2 } });
    return { ...practice(run, out, { lead, turns: 2, mates, rivals, ground: "street", rules: { weather: "Snow", possession: true } }), task: "The pavement · " + lead.name + " has the ball. Score, or keep it for two turns." };
  },
  settle: (two, outcome) => outcome === "won" ? { ...two, flags: { ...two.flags, boat: "free" } } : two,
};
