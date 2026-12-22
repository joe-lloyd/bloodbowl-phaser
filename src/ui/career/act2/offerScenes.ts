import type { Cue } from "../../../boundary/direction";
import type { ClubPlayer } from "../../../boundary/careerActTwo";
import { exchange, me, type Line, type Scene } from "../story";
import { cardOf, type Temper } from "./deck";
import { stays, wantsToStay } from "./offers";
import { alf, portraits, tallow, venn } from "./portraits";
import { has } from "./quirks";

const penny = 1;
const { brass } = portraits;

interface Voice {
  asks: string;
  stays: string;
  leaves: string;
}

const voices: Record<Temper, Voice> = {
  Brash: { asks: "It’s good money and I’m worth it. Say I’m not.", stays: "I told them no. Loudly.", leaves: "They asked who their best player was. You never asked." },
  Gentle: { asks: "It’s kind of them. I don’t know what to say to it.", stays: "I gave it back. I said thank you.", leaves: "I’m sorry. I’ve washed the shirt." },
  Gloomy: { asks: "Somebody wants me. I assumed it was a mistake.", stays: "I’m staying. It’ll be just as damp there.", leaves: "It’s a bench there too, I expect. It’s a warmer one." },
  Chatty: { asks: "They’ve got a bath with taps, Coach! Two taps! What do I do?", stays: "I said no! Then I told them why, for about an hour.", leaves: "I’ll write to you! I can’t write. I’ll send somebody." },
  Proud: { asks: "They came to me. I’d like you to know that.", stays: "I turned them down. I’d like that noticed.", leaves: "They said I’d play. That was all it took." },
  Jittery: { asks: "Is it a trick? It’s a trick, isn’t it? What do I do?", stays: "I’ve eaten it. The offer. Now nobody can use it.", leaves: "Don’t be cross. Are you cross? I’ve already gone." },
};

const [toBrassTitle, toRecruitTitle] = ["A sure thing", "Folded once"];

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

function choices(stay: string, go: string, number: number): Cue["answers"] {
  return [
    { label: "Stay. Shirt " + String(number) + "’s yours.", reaction: stay, tone: "nod" },
    { label: "It’s good money. Take it.", reaction: go, tone: "sink" },
  ];
}

function toBrass(player: ClubPlayer) {
  const plays = wantsToStay(player);
  return scene(toBrassTitle, exchange(penny, [brass, venn, me],
    [venn, "Brass! Twenty crowns, a new club and a locker with a door on it. It’s a sure thing.", { [venn]: "lean" }],
    [brass, "He said sure thing.", { [brass]: "startle" }],
    [me, "I heard him. I used to say it myself.", { [me]: "sink" }],
    [venn, "What does he give you? Half a bucket and a number two?", { [venn]: "lean" }],
    [brass, plays ? "I play. Every week." : "I watch, mostly. It’s a good view.", { [brass]: plays ? "nod" : "sink" }],
    [brass, "What do you say, Coach?", { [brass]: "lean" }, undefined,
      choices(plays ? "Right. I’m not signing that, then." : "You’d have to put me on the pitch, Coach.", "Oh. Right.", player.number)],
  ));
}

const lesson: Line = [alf, "They’ll all get one of those before Lock Day. It’s who played these last weeks they remember, not what you tell them.", { [alf]: "lean" }];

function brassAnswers(staying: boolean) {
  const words: Line[] = staying ? [
    [venn, "You’ll be sorry. They’re always sorry.", { [venn]: "sink" }],
    [brass, "Six years. He never once asked if I could pass.", { [brass]: "nod" }],
    [me, "Saturday, then. Shirt two.", { [venn]: "off", [me]: "nod" }],
  ] : [
    [venn, "Sensible lad. Leave the shirt.", { [venn]: "nod" }],
    [brass, "Sorry, Coach. He says I’ll play.", { [brass]: "sink" }],
    [me, "Leave it on the peg. I’ll count it anyway.", { [venn]: "off", [me]: "sink" }],
  ];
  const table = exchange(penny, [brass, venn, me], ...words);
  return scene(toBrassTitle, [...table, ...exchange(penny, [me, alf], lesson)]);
}

function voiceOf(player: ClubPlayer) {
  return voices[cardOf(player.recruit ?? "")?.temper ?? "Gentle"];
}

function quoted(name: string, words: string) {
  return name + " says: ‘" + words + "’";
}

function toRecruit(player: ClubPlayer) {
  const wish = quoted(player.name, voiceOf(player).asks);
  const replies = choices("I’ll pass that on.", "I’ll pass that on. I won’t enjoy it.", player.number);
  return scene(toRecruitTitle, exchange(penny, [me, tallow, alf],
    [tallow, "An offer from Mr Venn, for " + player.name + ". It’s folded once. He asked me to say that.", { [alf]: "off", [tallow]: "nod" }],
    [me, "Shouldn’t you give that to the player?", { [alf]: "off" }],
    [tallow, "I have. This is your copy.", { [alf]: "off", [tallow]: "lean" }],
    [alf, wish, { [alf]: "lean" }, undefined, replies],
  ));
}

function reason(player: ClubPlayer, asked: boolean, staying: boolean) {
  if (staying) return has(player, "loyal") ? "Never even opened it." : "That’s one he won’t get.";
  if (!asked) return "Well. You did say to take it.";
  return has(player, "price") ? "Two matches in a row, that one needed. Always did have a price." : "It’s who played that they remember, Coach. Not what you tell them.";
}

function recruitAnswers(player: ClubPlayer, asked: boolean, staying: boolean) {
  const voice = voiceOf(player);
  return scene(toRecruitTitle, exchange(penny, [me, alf],
    [alf, quoted(player.name, staying ? voice.stays : voice.leaves), { [alf]: staying ? "nod" : "sink" }],
    [alf, reason(player, asked, staying), { [alf]: "lean" }],
    [me, staying ? "Good. Write the name down twice." : "Leave the shirt on its peg.", { [me]: staying ? "nod" : "sink" }],
  ));
}

export const nobodyToAsk = scene(toRecruitTitle, exchange(penny, [me, tallow],
  [tallow, "Mr Venn asked me for a list of your recruits. I told him it was a short one.", { [tallow]: "nod" }],
  [me, "How short?"],
  [tallow, "I gave him his paper back.", { [tallow]: "lean" }],
));

export function offerScene(player: ClubPlayer) {
  return player.cast === "brass" ? toBrass(player) : toRecruit(player);
}

export function answerScene(player: ClubPlayer, asked: boolean) {
  const staying = stays(player, asked);
  return player.cast === "brass" ? brassAnswers(staying) : recruitAnswers(player, asked, staying);
}
