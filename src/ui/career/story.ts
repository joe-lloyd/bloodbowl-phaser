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

const me = -1;
const pip = 5;
const venn = 6;
const nell = 7;
const wick = 8;
const kit = 9;
const walter = 10;
const ref = 11;
const alf = 12;

export function tally(results: Result[], start: number) {
  const match = results.slice(start, start + 2);
  const us = match.filter(r => r.side === "us").length;
  const them = match.filter(r => r.side === "them").length;
  return { score: String(us) + " – " + String(them), margin: us - them };
}

function rejection(result: Result): string {
  if (result.side !== "us") return "Leave the shirt, will you? There’s a good lad coming in tomorrow.";
  if (result.number === 2) return "Perfect. Kit’s got his place. Sorry, that was the last one.";
  return "I gave you one instruction. Think you’re too good to listen? Find another club.";
}

function paper(result: Result): Line {
  if (result.side !== "us") return [alf, "Here. Last re-roll token in the tin. Slip it in your boot for the pub game."];
  if (result.number === 2) return [kit, "I owe you. If we meet again, I’ll tell you which way they’re going."];
  return [pip, "Look at that. Your lot made the evening paper. The scouts read that, you know."];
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
      [alf, "Hold still. I can’t unpick your name while you’re breathing like that.", 5],
      [me, "I’ve still got two turns left.", 5],
      [alf, "I know. Takes me three to get the stitching out.", 5],
      [venn, run.name + "! Six years on the bench and you still come out last.", 0, "Six years on the bench and you still come out last!"],
      [me, past[run.origin]],
      [kit, "Dad says if I score today I get a place. Mum’s had a cake made."],
      [me, "Funny. I was going to buy one of those."],
      [venn, "Number one! Ball’s yours. Get it to my boy on your wing. That’s an order."],
    ],
    task: "Two turns in pouring rain. Control all three triallists. You’re #1. Set up Kit (#2) or dodge through for your own touchdown.",
    answers: ["Take the field"],
  };
}

function shirts(run: Career): Scene {
  const result = entry(run.results, 0);
  return {
    title: "2 · Winner keeps the shirts", place: 1,
    words: [
      [venn, rejection(result), 0],
      [alf, "Before you kick that locker, have a look at yesterday’s team photo.", 5],
      [me, "That’s Kit. In my shirt.", 5],
      paper(result),
      [pip, "Pip. Bookmaker, scout, very occasionally sober. Fancy a game where they pick the team AFTER you turn up?", 6],
      [nell, "Four a side. I stitched a little flower on every collar. Helps the mothers identify them."],
      [me, "Where do the reserves sit?"],
      [nell, "What reserves? Two " + run.crew + " hires outside, plus you. You’ll need one more.", 1, "What reserves? Two hires outside, plus you. You’ll need one more."],
      [pip, "I’m quick. Nell’s the size of a carriage. Either way, put us down as " + run.club + ".", 1, "I’m quick. Nell’s the size of a carriage. Either way, put us down."],
    ],
    task: "Street Bowl. First touchdown takes the shirts and a sewer re-roll. After four turns each, possession wins. Loose ball? Nell keeps the lot.",
    answers: ["Pip · Goblin dodger", "Nell · Ogre blocker"],
  };
}

function delivery(run: Career): Scene {
  return {
    title: "3 · Signed for on delivery", place: 2,
    words: [
      [nell, run.results[1]?.side === "us" ? "They fit! Look at you. Almost a real team." : "Flour sacks it is. Paint your numbers nice and big.", 1],
      [pip, "Found us a paying job. How does everyone feel about getting a little bit wet?", 1],
      [wick, "Name’s Wick. Walk me and this leather parcel past the inspectors. Both of us, together."],
      [me, "Did the ball just sneeze?"],
      [wick, "Nobody opens it. Especially if it asks nicely."],
      [ref, "Please."],
      [wick, "The outside ledge is quicker. Middle’s safer if you keep me between you."],
    ],
    task: "Five against six. Five turns. Sticky Sludge helps pickups but stops passes. Score with #5 for a paid re-roll at the market. Watch the pits.",
    answers: ["Escort down the middle", "Send #5 ahead by the wall"],
  };
}

function market(run: Career): Scene {
  const sewer = entry(run.results, 2);
  return {
    title: "4 · One drive only", place: 4,
    words: [
      [ref, "Finally. Air. Good evening. You’re all in violation of the league’s transport regulations.", 2],
      [me, "We smuggled a referee?", 2],
      [wick, "Banned for insisting on fair play. My sister Minn and I are coming with you.", 2],
      [wick, sewer.side === "us" && sewer.number === 5 ? "Here’s your fee. One re-roll, good for the next drive." : "The parcel came in late. You owe me a trip back.", 2],
      [pip, "Our faces are on a poster! Underneath a much bigger face."],
      [walter, "Big Walter. Pleasure. Would you mind taking a step back? You’re standing on my dressing gown."],
      [pip, "Good news. The fishmongers can only afford him for one drive."],
      [walter, "Two, if you count the carriage home."],
    ],
    task: "Defend for three turns. Walter (#1) has Block and Guard. Choose who learns Guard to counter him. You get a return drive once he’s gone.",
    answers: ["Guard the middle · #1", "Guard the flank · #3"],
  };
}

function reply(run: Career): Scene {
  const trialResult = entry(run.results, 0);
  return {
    title: "4 · The return drive", place: 4,
    words: [
      [walter, "That’s my hour. I’m opening a bakery at four. Signed buns, if you’re interested."],
      [pip, "Somebody just bought a ticket to see US. Just the one, mind. Still. Never happened before."],
      trialResult.number === 2 && trialResult.side === "us"
        ? [kit, "That favour I owe you. They’re slow on the outside. Take a re-roll."]
        : [wick, "Minn’s spotted a gap down the side. She’d like you to trust her."],
      [me, "Why does everybody keep asking me?"],
      [wick, "You count us after every hit. Who taught you that?"],
      [me, "Nobody ever counted me."],
    ],
    task: "Three turns to answer. Walter has left. Attack the centre with #1 or run around the stalls with #6. Both drives count.",
    answers: ["Through the middle · #1", "Take the outside · #6"],
  };
}

function lights(run: Career): Scene {
  const money = tally(run.results, 3);
  return {
    title: "5 · The team sheet", place: 3,
    words: [
      [nell, "Market result, " + money.score + ". " + (money.margin > 0 ? "Keep the purse. Buy a re-roll for your last drive." : "We passed a hat round. You’ve got your entry fee."), 1],
      [pip, "Crown need somebody cheap for a curtain-raiser. Congratulations, we’re the cheapest team in town.", 6],
      [alf, "Seven players, eight names. You’ve left the box for coach empty.", 5],
      [me, "We haven’t got one.", 5],
      [pip, "Yes we have. We just haven’t discussed the salary.", 5],
      [kit, "Dad still runs the same play. Me on the wing. He thinks I don’t know any others."],
      [me, "You know, I really did want that cake."],
    ],
    task: "Three turns to stop Crown. They start in your trial formation, mirrored. Play your last drive or send in Ash and earn a re-roll from the sideline.",
    answers: ["One last shift", "Give Ash my shirt"],
  };
}

function breakTime(run: Career): Scene {
  return {
    title: "5 · The eighth shirt", place: 5,
    words: [
      [alf, run.results[5]?.choice ? "Your shirt fits Ash. How about we find you a coat?" : "That’s time. Ash is taking your place. Give us your shirt."],
      [me, "Just a minute. I want to remember what this feels like."],
      [wick, "They’re all out there with pencils. They think you’ve got a plan."],
      [me, "I know this formation. I spent six years watching it from the bench."],
      [venn, "Get it to the wing! That’s an order!", 3],
      [me, "Actually, that’s my call now.", 3],
    ],
    task: "Three turns under the lights. Choose who starts with the ball and inherits " + run.talent + ". Win on aggregate for a city berth, draw for a play-in, lose for the coastal qualifiers.",
    answers: ["Teach #2 on the wing", "Teach #6 in the backfield"],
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
      [me, "Leave it. Just put ‘Coach’."],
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
  const guests = new Set<number>();
  const exchange = scene.words.slice(start, end);
  for (const [speaker] of exchange) {
    if (speaker === me || (speaker === ref && scene.place === 2)) continue;
    guests.add(speaker);
  }
  return [hero, ...[...guests].slice(-2)];
}
