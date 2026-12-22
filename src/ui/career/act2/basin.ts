import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { entry } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { portraits, turvey } from "./portraits";
import { practice, side } from "./practice";
import type { StoryDrive } from "./stories";

const lockFloor = 2;
const { ash } = portraits;
const runners: readonly ClubPlayer["cast"][] = ["wick", "tam", "pip", "brass", "minn"];

function carriers({ club }: ActTwo) {
  const fit = club.filter(player => player.out === 0);
  const first = fit.find(player => player.cast === "ash") ?? fit[0] ?? entry(club, 0);
  const others = fit.filter(player => player !== first);
  const quick = runners.map(cast => others.find(player => player.cast === cast)).find(player => player !== undefined);
  return [first, quick ?? others[0] ?? first] as const;
}

function scene(...lines: Line[]): Scene {
  return { title: "The Basin", words: exchange(lockFloor, [me, turvey, ash], ...lines), task: "", answers: [] };
}

function before(two: ActTwo) {
  const [first, second] = carriers(two);
  return scene(
    [turvey, "Mind the edge. That’s the sluice behind you. Down here’s been dry for forty years, and people still fall in.", { [ash]: "off", [turvey]: "lean" }],
    [me, "What is it?", { [ash]: "off" }],
    [turvey, "The Basin. The canal ended here. When the water went, the ward played on it. I’m Turvey. I keep it.", { [ash]: "off", [turvey]: "nod" }],
    [ash, "There are lines on it, Coach. Fresh ones.", { [ash]: "startle" }],
    [turvey, "I do them on Sundays. Venn sent a man to tell me to stop."],
    [me, "And who are they?", { [me]: "lean" }],
    [turvey, "The Wake. They came up through the lock floor on Tuesday. They think it’s a grave. It’s an easy mistake.", { [turvey]: "sink" }],
    [ash, "They had our boots once.", { [ash]: "lean" }],
    [turvey, "Three turns. Get past them and they’ll go. They can’t stand being beaten. Who’s got the ball?", { [turvey]: "nod" }, undefined, [
      { label: first.name + " has it.", reaction: "Good. Go through the middle. It’s the driest bit.", tone: "nod" },
      { label: second.name + " has it.", reaction: "Good. They’re slow to turn. It’s all the lying down.", tone: "lean" },
    ]],
  );
}

const lockDay: Line[] = [
  [turvey, "Now listen. The deed to this place goes to auction on Lock Day, after your last league match. Highest bid has it.", { [turvey]: "lean" }],
  [me, "And Venn’s bidding.", { [me]: "sink" }],
  [turvey, "With your rent. Every crown you pay him goes in that purse. He thinks it’s funny.", { [turvey]: "nod" }],
  [ash, "So we’re paying for both sides of it.", { [ash]: "startle" }],
  [turvey, "You bid what’s in your tin. And every supporter you’ve got will put in a crown of their own, if you’ve earned it.", { [turvey]: "lean" }],
  [me, "Will you back us?"],
  [turvey, "A team turns up. A club’s still here when it doesn’t. Ask me again when you’re a club.", { [turvey]: "nod" }],
];

const results: Record<"won" | "lost", Line[]> = {
  won: [
    [turvey, "There they go. They’ve left an arm. I’ll put it by the gate.", { [turvey]: "nod" }],
    [ash, "Does it count as a tackle if they come apart?", { [ash]: "hop" }],
  ],
  lost: [
    [turvey, "They’ll go when it rains. They hate rain. It fills them up.", { [turvey]: "nod" }],
    [ash, "We’ll have them next time. We’ve got to play them next time.", { [ash]: "sink" }],
  ],
};

function wake() {
  return side({ name: "The Wake", roster: R.SHAMBLING_UNDEAD, players: ["Moss", "Lid", "Sexton", "Damp"], colours: { primary: 0x3b_4a_3f, secondary: 0xc9_d1_b8 } });
}

export const basin: StoryDrive = {
  before,
  after: (_, outcome) => scene(...results[outcome], ...lockDay),
  drive: (run: Career, two: ActTwo, call: number) => {
    const lead = entry(carriers(two), call);
    return { ...practice(run, two, { lead, turns: 3, mates: 3, rivals: wake() }), task: "The Basin · " + lead.name + " has the ball. Three turns to score." };
  },
  settle: two => two,
};
