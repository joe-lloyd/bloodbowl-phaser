import type { Career, Result } from "../../boundary/career";
import { entry } from "./squad";

type Line = [speaker: number, text: string, setting?: number, recording?: string];
export interface Scene {
  title: string;
  place: number;
  words: Line[];
  task: string;
  answers: string[];
}

export const people = ["Pip", "Coach Venn", "Nell", "Wick", "Kit Venn", "Big Walter", "The referee", "Alf · Kit man", "Minn", "Ash"] as const;

const me = -1;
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

function rejection(result: Result): string {
  if (result.side !== "us") return "Time’s up. Kit gets the last spot. Leave your shirt with Alf.";
  if (result.number === 2) return "Lovely pass. Kit gets the last spot. We won’t need you back tomorrow.";
  return "I told you to set up my boy. He gets the spot. You’re out.";
}

function paper(result: Result): Line {
  if (result.side !== "us") return [alf, "Here. Last re-roll token in the tin. Take it down to the Bent Penny.", 5];
  if (result.number === 2) return [kit, "I owe you. If we meet again, I’ll tell you which way they’re going.", 5];
  return [pip, "Saw that touchdown. Crown’s loss, if you ask me.", 6];
}

const past: Record<Career["origin"], string> = {
  Human: "Took a second job carrying the kit just to get on the team bus.",
  Orc: "My clan sent me here to break records. So far it’s two benches and a sink.",
  Elf: "Six years is nothing to an elf. Try telling that to my knees.",
  "Chaos cultist": "Four gods. Four separate promises of glory. Still waiting.",
  Necromancer: "I can raise the dead. Apparently I can’t raise my asking price.",
};

function trial(run: Career): Scene {
  return {
    title: "1 · The trial", place: 0,
    words: [
      [alf, "One place left at Crown, and Venn’s got me picking your name off the shirt.", 5],
      [me, "Alf, it’s my last trial. I’ve still got two turns.", 5],
      [alf, "I know. Takes me three to get the stitching out.", 5],
      [venn, run.name + "! Six years on the bench and you still come out last.", 0, "Six years on the bench and you still come out last!"],
      [me, past[run.origin]],
      [kit, "Dad says if I score today I get a place. Mum’s had a cake made."],
      [me, "Funny. I was going to buy one of those."],
      [venn, "Number one! Ball’s yours. Get it to my boy on your wing. That’s an order."],
    ],
    task: "Two turns. You’re #1. Set up Kit (#2) or score yourself.",
    answers: ["Take the field"],
  };
}

function shirts(run: Career): Scene {
  const result = entry(run.results, 0);
  return {
    title: "2 · Winner keeps the shirts", place: 1,
    words: [
      [venn, rejection(result), 0],
      [alf, "Here’s yesterday’s team photo. Look who’s wearing number one.", 5],
      [me, "That’s Kit. In my shirt. They’d already picked him.", 5],
      paper(result),
      [pip, "Pip. Bookmaker. You want another crack at Crown? Enter your own team.", 6],
      [me, "I’ve got two mates who’d play. We haven’t even got shirts.", 6],
      [nell, "Then play my pub team. Four a side. Beat us and I’ll kit you out."],
      [me, "Where do the reserves sit?"],
      [nell, "What reserves? You and two " + run.crew + " hires make three. Pick a fourth.", 1, "What reserves? You and your two mates make three. Pick a fourth."],
      [pip, "I can run. Nell can stop a carriage. Who gets the last shirt for " + run.club + "?", 1, "I can run. Nell can stop a carriage. Who gets the last shirt?"],
    ],
    task: "Score first or hold the ball after four turns to win the shirts.",
    answers: ["Pip · Goblin dodger", "Nell · Ogre blocker"],
  };
}

function delivery(run: Career): Scene {
  return {
    title: "3 · Signed for on delivery", place: 2,
    words: [
      [nell, run.results[1]?.side === "us" ? "They fit! Look at you. Almost a real team." : "Flour sacks it is. Paint your numbers nice and big.", 1],
      [pip, "Still need the entry fee for Crown. There’s a courier paying cash down at the sluice.", 1],
      [wick, "Wick. I’m your fifth player. Get me across their line with this parcel and I’ll pay you."],
      [me, "Did your parcel just sneeze?"],
      [wick, "Nobody opens it. Especially if it asks nicely."],
      [ref, "Please."],
      [wick, "The outside ledge is quicker. Middle’s safer if you keep me between you."],
    ],
    task: "Get #5 across in five turns. The sludge stops passes.",
    answers: ["Escort down the middle", "Race along the wall"],
  };
}

function market(run: Career): Scene {
  const sewer = entry(run.results, 2);
  return {
    title: "4 · One drive only", place: 4,
    words: [
      [ref, "Finally. Air. Good evening. You’re all in violation of the league’s transport regulations.", 2],
      [me, "We smuggled a referee?", 2],
      [wick, "They locked him up for calling a fair game. He’s due at the fish market.", 2],
      [wick, sewer.side === "us" && sewer.number === 5 ? "Here’s your fee. One re-roll, good for the next drive." : "The parcel came in late. You owe me a trip back.", 2],
      [wick, "There’s prize money at the market. My sister Minn and I will play for you."],
      [minn, "I’m Minn. I’ll take number six. Who’s the big lad in the dressing gown?"],
      [pip, "Win this and we can afford Crown. Trouble is, the fishmongers hired a star."],
      [walter, "Big Walter. Pleasure. Would you mind taking a step back? You’re standing on my dressing gown."],
      [pip, "Good news. The fishmongers can only afford him for one drive."],
      [walter, "Two, if you count the carriage home."],
    ],
    task: "Stop Walter’s team for three turns. Who gets Guard?",
    answers: ["Guard the middle · #1", "Guard the flank · #3"],
  };
}

function reply(run: Career): Scene {
  const trialResult = entry(run.results, 0);
  return {
    title: "4 · The return drive", place: 4,
    words: [
      [walter, "That’s my hour. I’m opening a bakery at four. Signed buns, if you’re interested."],
      [pip, "Our ball now. Everyone’s looking at you. What’s the play?"],
      trialResult.number === 2 && trialResult.side === "us"
        ? [kit, "That favour I owe you. They’re slow on the outside. Take a re-roll."]
        : [wick, "Minn’s spotted a gap down the side. She’d like you to trust her."],
      [me, "Why does everybody keep asking me?"],
      [wick, "You count us after every hit. Who taught you that?"],
      [me, "Nobody ever counted me."],
    ],
    task: "Three turns to score. Who takes the ball?",
    answers: ["Middle · #1", "Outside · #6"],
  };
}

function lights(run: Career): Scene {
  const money = tally(run.results, 3);
  return {
    title: "5 · The team sheet", place: 3,
    words: [
      [nell, "Market result, " + money.score + ". " + (money.margin > 0 ? "Keep the purse. Buy a re-roll for your last drive." : "We passed a hat round. You’ve got your entry fee."), 1],
      [pip, "We’re in! Seven of us against Crown Academy. Beat them and we go straight to the city qualifiers.", 6],
      [alf, "Ash is here to take your spot when you come off. Who do I put down as coach?", 5],
      [me, "We haven’t got one.", 5],
      [ash, "Then who’s been drawing all those little arrows on the back of my hand?", 5],
      [pip, "When I got flattened, you were the one who counted us back in. We voted. It’s you.", 5],
      [alf, "You can play the first drive if you want. After that, they need you on the sideline.", 5],
      [kit, "Dad still runs the same play. Me on the wing. He thinks I don’t know any others."],
      [me, "You know, I really did want that cake."],
    ],
    task: "Hold off Crown for three turns. Who plays #1?",
    answers: ["One last shift", "Ash · +1 re-roll"],
  };
}

function breakTime(run: Career): Scene {
  return {
    title: "5 · The eighth shirt", place: 5,
    words: [
      [alf, run.results[5]?.choice ? "Your shirt fits Ash. How about we find you a coat?" : "That’s time. Ash is taking your place. Give us your shirt."],
      [me, "Just a minute. I want to remember what this feels like."],
      run.results[5]?.choice
        ? [ash, "Other hand this time, Coach. I sweated the arrows off."]
        : [wick, "It’s our ball, Coach. Who do you trust to carry it?"],
      [me, "I know where Venn leaves a gap. Spent six years watching it from the bench."],
      [venn, "Get it to the wing! That’s an order!", 3],
      [me, "Actually, that’s my call now.", 3],
    ],
    task: "Three turns. Who gets the ball and " + run.talent + "?",
    answers: ["Wing · #2", "Backfield · #6"],
  };
}

function credits(run: Career): Scene {
  const { margin, score } = tally(run.results, 5);
  let destination = "A play-in at the docks. Could’ve gone worse.";
  if (margin > 0) destination = "We’re through! City qualifiers, first thing Monday.";
  else if (margin < 0) destination = "Coastal qualifiers. I got us a ferry. Don’t lean on the railings.";
  return {
    title: "Act I · Full time", place: 7,
    words: [
      [ref, run.club + " against Crown Academy. " + score + ". And yes, I have counted twice.", 3, "Full time. " + score + ". And yes, I have counted twice."],
      [kit, "You should come round Sunday. Mum kept a slice for you.", 3],
      [pip, destination, 6],
      [alf, run.results.some(r => r.dead.length > 0) ? "Here’s your coat. Stitched the names of the ones we lost on the inside." : "Here’s your coat. Seven little flowers in the lining. Nell’s idea.", 5],
      [alf, "Want me to put your name on the back?", 5],
      [me, "Leave it. Just put ‘Coach’.", 5],
      [nell, "Coach " + run.name + ". Fancy a game?", 7, "Coach. Fancy a game?"],
    ],
    task: destination, answers: [],
  };
}

export function chapter(run: Career) {
  return entry([trial, shirts, delivery, market, reply, lights, breakTime, credits], run.results.length)(run);
}

export function voiceFile(face: number, words: string) {
  const cue = words.toLowerCase().replaceAll(/[’‘]/g, "").split(/[^a-z0-9]+/).filter(Boolean).slice(0, 5).join("-");
  return "/career/voice/" + String(face) + "-" + cue + ".mp3";
}

export function castAt(scene: Scene, page: number, hero: number) {
  const location = (i: number) => entry(scene.words, i)[2] ?? scene.place;
  const place = location(page);
  let start = page;
  while (start > 0 && location(start - 1) === place) start--;
  const first = entry(scene.words, start)[0];
  const end = page + (first === me && start === page ? 2 : 1);
  const guests: number[] = [];
  const exchange = scene.words.slice(start, end);
  for (const [speaker] of exchange) {
    if (speaker === me || (speaker === ref && scene.place === 2)) continue;
    if (!guests.slice(-2).includes(speaker)) guests.push(speaker);
  }
  return [hero, ...guests.slice(-2)];
}
