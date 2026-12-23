import type { Career, Result } from "../../boundary/career";
import { directions } from "./performance";
import type { Cue, Pose } from "../../boundary/direction";
import { ending, options, road } from "./roadStory";
import { fixtureFor, tourPlan, type TourFixture } from "./tour";
import { lostRecruit } from "./week";
import { entry } from "./squad";

export type Line = [speaker: number, text: string, poses?: Partial<Record<number, Pose>>, alias?: string | undefined, replies?: Cue["answers"]];

export function exchange(place: number, cast: number[], ...lines: Line[]) {
  return lines.map(([speaker, text, poses = {}, alias, replies]) => ({
    place, cast, speaker, text, ...directions(poses), alias, replies,
    onStage: cast.filter(person => poses[person] !== "off"),
  }));
}

export interface Scene {
  title: string;
  words: ReturnType<typeof exchange>;
  task: string;
  answers: string[];
}

export const people = ["Pip", "Coach Venn", "Nell", "Wick", "Kit Venn", "Big Walter", "The referee", "Alf · Kit man", "Minn", "Ash"] as const;

const newcomers = ["Brass", "Tallow", "Turvey", "Tam", "Ida Venn", "Hester Inch", "Lug Bell", "Dot Farthing", "Mercy Scrip", "Len Suds", "Moss Pike", "Bess Nail", "Orra Fen", "Sid Noon", "Coach Venn", "Thalen"] as const;

export function personName(actor: number) {
  return people[actor - 5] ?? entry(newcomers, actor - 20);
}

export const me = -1;
const pip = 5;
const venn = 6;
const nell = 7;
const wick = 8;
const kit = 9;
const walter = 10;
const ref = 11;
const alf = 12;
const minn = 13;
const ash = 14;

export function tally(results: Result[], start: number) {
  const match = results.slice(start, start + 2);
  const us = match.filter(r => r.side === "us").length;
  const them = match.filter(r => r.side === "them").length;
  return { score: String(us) + " – " + String(them), margin: us - them };
}

export function kitFavour(result: Result | undefined) {
  return result?.side === "us" && result.number === 2;
}

function verdict(result: Result): Line[] {
  if (kitFavour(result)) return [
    [venn, "That’s the winner! Just how I drew it up. Kit, you’re in.", { [kit]: "fired" }],
    [me, "I did exactly what you asked. What else did I have to do?", { [me]: "lean" }],
  ];
  if (result.side === "us") return [
    [venn, "We won. I did say to get the ball to Kit, mind. He gets the shirt.", { [kit]: "nod" }],
    [me, "We scored without him. How does that get him the job?", { [me]: "startle" }],
  ];
  return [
    [venn, "Time’s up. No goal for us. Kit, the last place is yours.", { [me]: "sink" }],
    [me, "He didn’t score either. When did you decide?", { [me]: "lean" }],
  ];
}

const past: Record<Career["origin"], string> = {
  Human: "Took a second job carrying the kit just to get on the team bus.",
  Orc: "My clan sent me here to break records. So far it’s two benches and a sink.",
  Elf: "Six years is nothing to an elf. Try telling that to my knees.",
  "Chaos cultist": "Four gods. Four separate promises of glory. Still waiting.",
  Necromancer: "I can raise the dead. Apparently I can’t raise my asking price.",
  Skaven: "Fastest thing in the tunnels, me. Nobody keeps times in the tunnels.",
  Goblin: "You said I’d start when I got taller. That was six years ago.",
  "Wood Elf": "I left a four-hundred-year-old tree for this. The tree had better benches.",
};

function trial(run: Career): Scene {
  return {
    title: "1 · The trial",
    words: [
      ...exchange(5, [me, alf],
        [alf, run.week ? "Twelve crowns for a trial? That’s the rent tin, that is. Do Ash and Minn know?" : "One place left at Crown, and Venn’s got me picking your name off the shirt."],
        [me, run.week ? "I told them it’s a sure thing. Two turns. I only need two turns." : "Alf, it’s my last trial. I’ve still got two turns.", { [me]: "lean" }],
        [alf, run.week ? "Venn’s already counting your coins. Go on. I’ll leave your name on for now." : "I know. Takes me three to get the stitching out.", { [alf]: "nod" }],
      ),
      ...exchange(0, [me, kit, venn],
        [venn, run.name + (run.week ? "! Twelve crowns, exact. Six years on the bench and you still pay full price." : "! Six years on the bench and you still come out last."), { [kit]: "off", [venn]: "lean" }],
        [me, past[run.origin], { [kit]: "off" }],
        run.week ? [kit, "Set me up today? Just one touchdown Dad didn’t buy. Mum’s had a cake made.", { [kit]: "hop" }, undefined,
          options(["What flavour?", "Lemon. Mum iced my name on it yesterday. Dad said to keep that bit quiet."], ["There’s only one place.", "I know. It’s been mine since yesterday. Sorry."])]
          : [kit, "Dad says if I score today I get a place. Mum’s had a cake made.", { [kit]: "hop" }, undefined,
          options(["What flavour?", "Lemon. She puts a whole one in. Skin and everything."], ["There’s only one place.", "Oh. I thought they’d told you."])],
        [me, run.week ? "So my rent bought your cake." : "I’ve waited six years for a slice of that cake.", { [me]: "sink" }],
        [venn, "Number one! Ball’s yours. Get it to my boy on the wing. That’s an order.", { [venn]: "lean", [kit]: "nod" }],
      ),
    ],
    task: run.week ? "Two turns. You’re #1. Get Kit (#2) across for a Sunday re-roll." : "Two turns to score. You’re #1. If Kit (#2) scores, he owes you a favour.",
    answers: ["Take the field"],
  };
}

function shirts(run: Career): Scene {
  const result = entry(run.results, 0);
  return {
    title: "2 · Winner keeps the shirts",
    words: [
      ...exchange(0, [me, kit, venn],
        [venn, "Kit! Get over here, son.", { [kit]: "off" }],
        ...verdict(result),
        [venn, "I signed my son yesterday. Leave your shirt with Alf.", { [kit]: "quiet", [me]: "sink" }],
        [kit, kitFavour(result) ? "I thought you knew. I owe you one for that touchdown." : "I thought you knew. I’m sorry.", { [venn]: "off", [kit]: "nod" }],
        [me, "Keep the shirt. Next time I play Crown, I’ll have my own team.", { [venn]: "off", [me]: "lean" }],
      ),
      ...exchange(1, [nell, pip, me],
        [pip, "Pip. Bookmaker. I hear you’re putting a team together to take on Crown.", { [nell]: "off", [pip]: "hop" }],
        [me, "I’ve got two mates who’d play. We haven’t even got shirts.", { [nell]: "off" }],
        [nell, "Then play my pub team. Four a side. Beat us and I’ll kit you out.", { [nell]: "lean" }],
        [me, "Where do the reserves sit?"],
        [nell, "What reserves? You and two " + run.crew + " hires make three. Pick a fourth.", { [nell]: "lean", [me]: "startle" }],
        [pip, "I can run. Nell can stop a carriage. Who gets the last shirt for " + run.club + "?", { [pip]: "hop" }],
      ),
    ],
    task: "Score first or hold the ball after four turns to win the shirts.",
    answers: ["Pip · Goblin dodger", "Nell · Ogre blocker"],
  };
}

function delivery(run: Career): Scene {
  return {
    title: "3 · Signed for on delivery",
    words: [
      ...exchange(1, [nell, pip, me],
        [nell, run.results[1]?.side === "us" ? "They fit! Look at you. Almost a real team." : "Flour sacks it is. Paint your numbers nice and big."],
        [pip, "Still need the entry fee for Crown. There’s a courier paying cash down at the sluice.", { [pip]: "lean" }],
      ),
      ...exchange(2, [me, wick],
        [wick, "Wick. I’m your fifth player. Get me across their line with this parcel and I’ll pay you."],
        [me, "Did your parcel just sneeze?", { [wick]: "startle" }],
        [wick, "Nobody opens it. Especially if it asks nicely.", { [wick]: "lean" }],
        [wick, "Please.", { [wick]: "hop", [me]: "startle" }, "The parcel"],
        [wick, "The outside ledge is quicker. Middle’s safer if you keep me between you."],
      ),
    ],
    task: "Get #5 across in five turns. The sludge stops passes.",
    answers: ["Escort down the middle", "Race along the wall"],
  };
}

function market(run: Career): Scene {
  const sewer = entry(run.results, 2);
  return {
    title: "4 · One drive only",
    words: [
      ...exchange(2, [me, ref, wick],
        [ref, "Finally. Air. Good evening. You’re all in violation of the league’s transport regulations.", { [ref]: "hop" }],
        [me, "We smuggled a referee?", { [me]: "startle" }],
        [wick, "They locked him up for calling a fair game. He’s due at the fish market.", { [ref]: "sink" }],
        [wick, sewer.side === "us" && sewer.number === 5 ? "Here’s your fee. One re-roll, good for the next drive." : "The parcel came in late. You owe me a trip back.", { [ref]: "off" }],
        [wick, "There’s prize money at the market. My sister Minn and I will play for you.", { [ref]: "off" }],
      ),
      ...exchange(4, [walter, minn, me],
        [minn, "I’m Minn. I’ll take number six. Who’s the big lad in the dressing gown?", { [walter]: "off" }],
        [me, "The fishmongers hired a star. We need to beat them to afford Crown.", { [walter]: "off" }],
        [walter, "Big Walter. Pleasure. Would you mind taking a step back? You’re standing on my dressing gown.", { [walter]: "lean", [minn]: "startle" }],
        [minn, "Good news. The fishmongers can only afford him for one drive."],
        [walter, "Two, if you count the carriage home.", { [walter]: "nod" }],
      ),
    ],
    task: "Stop Walter’s team for three turns. Who gets Guard?",
    answers: ["Guard the middle · #1", "Guard the flank · #3"],
  };
}

function reply(run: Career): Scene {
  const favour = kitFavour(run.results[0]);
  const visitor = favour ? kit : minn;
  const aside = { [visitor]: "off" } as const;
  return {
    title: "4 · The return drive",
    words: exchange(4, [visitor, wick, me],
      [wick, "Walter’s gone home. Our ball now. Everyone’s looking at you. What’s the play?", aside],
      favour
        ? [kit, "Remember that touchdown at Crown? We’re square. Take a re-roll. They’re slow on the outside.", { [kit]: "nod" }]
        : [minn, "There’s a gap down the side. Give me the ball and I’ll show you.", { [minn]: "lean" }],
      [me, "Why does everybody keep asking me?"],
      [wick, "You count us after every hit. Who taught you that?", { ...aside, [wick]: "lean" }],
      [me, "Nobody ever counted me.", { ...aside, [me]: "sink" }],
    ),
    task: "Three turns to score. Who takes the ball?",
    answers: ["Middle · #1", "Outside · #6"],
  };
}

function lights(run: Career): Scene {
  const money = tally(run.results, 3);
  return {
    title: "5 · The team sheet",
    words: [
      ...exchange(4, [nell, pip, me],
        [nell, "Market result, " + money.score + ". " + (money.margin > 0 ? "Keep the purse. Buy a re-roll for your last drive." : "We passed a hat round. You’ve got your entry fee.")],
        [pip, "We’re in! Seven of us against Crown Academy. Beat them and we go straight to the city qualifiers.", { [pip]: "hop" }],
        [me, "We haven’t even got a coach.", { [me]: "sink" }],
        [pip, "When I got flattened, you were the one who counted us back in. We voted. It’s you.", { [me]: "startle", [pip]: "nod" }],
      ),
      ...exchange(5, [me, ash, alf],
        [alf, "Ash is here to take your spot when you come off, Coach.", { [ash]: "off" }],
        [me, "You heard about the vote, then?", { [ash]: "off" }],
        [ash, "Didn’t need to. Who’s been drawing all those little arrows on the back of my hand?", { [ash]: "lean" }],
        [alf, "You can play the first drive if you want. After that, they need you on the sideline."],
      ),
    ],
    task: "Hold off Crown for three turns. Who plays #1?",
    answers: ["One last shift", "Ash · +1 re-roll"],
  };
}

function breakTime(run: Career): Scene {
  return {
    title: "5 · The eighth shirt",
    words: [
      ...exchange(5, [me, ash, alf],
        [alf, run.results[5]?.choice ? "Your shirt fits Ash. How about we find you a coat?" : "That’s time. Ash is taking your place. Give us your shirt."],
        [me, "Just a minute. I want to remember what this feels like.", { [me]: "sink" }],
        [ash, "Other hand this time, Coach. I sweated the arrows off.", { [ash]: "quiet" }, undefined,
          options(["Draw your own.", "Really? Right. This one’s mine."], ["Give me your hand.", "I was hoping you’d let me try."])],
        [me, "I know where Venn leaves a gap. Spent six years watching it from the bench.", { [me]: "lean" }],
      ),
      ...exchange(3, [venn, kit, me],
        [venn, "Get it to the wing! That’s an order!", { [venn]: "lean" }],
        [kit, "They’ve got the ball, Dad.", { [venn]: "sink" }],
        [me, "That’s my call now.", { [me]: "lean", [venn]: "off" }],
      ),
    ],
    task: "Three turns. Who gets the ball and " + run.talent + "?",
    answers: ["Wing · #2", "Backfield · #6"],
  };
}

function qualifier(run: Career, game: TourFixture): Scene {
  const guide = lostRecruit(run, 7) ? minn : nell;
  const { margin, score } = tally(run.results, 5);
  const { task, answers } = tourPlan(run, game);
  let destination = "A play-in at the docks. Could’ve gone worse.";
  if (margin > 0) destination = "We’re through! City qualifiers, first thing Monday.";
  else if (margin < 0) destination = "Coastal qualifiers. I got us a ferry. Don’t lean on the railings.";
  return {
    title: game.title,
    words: [
      ...exchange(3, [ref, kit, me],
        [ref, run.club + " against Crown Academy. " + score + ". And yes, I have counted twice.", { [kit]: "off" }],
        [me, "You know, I really did want that cake.", { [me]: "sink" }],
        [kit, run.week ? "Dad said to cut you a slice. Thin, mind. He’s had an expensive week." : "You should come round Sunday. Mum kept a slice for you.", { [ref]: "off", [kit]: "nod" }],
      ),
      ...(run.week ? exchange(1, [me, ash, minn],
        [minn, "Seven at kick-off. The clerk paid us. They made Venn count out his losing bet in front of the whole pub."],
        [ash, "We took a vote. Every time someone hit the dirt you stopped and counted us back in. We want you coaching.", { [ash]: "quiet" }],
        [me, "Six votes. Who put the seventh one in?"],
        [minn, "That’s your handwriting. You wrote it on the rent tin."],
        [ash, "I’ll take your shirt. Thalen can have mine. You get the whistle.", { [ash]: "fired" }],
      ) : []),
      ...exchange(7, [me, alf, guide],
        [guide, destination, { [alf]: "off" }],
        [alf, run.results.some(r => r.dead.length > 0) ? "Here’s your coat. Stitched the names of the ones we lost on the inside." : "Here’s your coat. Seven little flowers in the lining. Nell’s idea."],
        [alf, "Want me to put your name on the back?", { [alf]: "lean" }],
        [me, "Leave it. Just put ‘Coach’.", { [me]: "nod" }],
        [guide, "Coach " + run.name + ". Fancy a game?", { [guide]: "lean" }],
        [alf, "First qualifier against the " + game.opponent + ". Every club gets a place on the winter tour. A win buys us a re-roll."],
        [me, "Tell Ash to draw up a play of her own. We’ll take both to the line."],
      ),
    ],
    task: destination + " " + task, answers,
  };
}

export function chapter(run: Career) {
  const game = fixtureFor(run);
  if (game) return run.results.length === 7 ? qualifier(run, game) : road(run, game);
  if (run.results.length > 7) return ending(run);
  return entry([trial, shirts, delivery, market, reply, lights, breakTime], run.results.length)(run);
}
