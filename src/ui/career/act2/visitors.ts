import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Scene } from "../story";
import type { Choice } from "./choices";
import { crossing as fares } from "./ledger";
import { alf, dot, portraits } from "./portraits";
import { entered, line } from "./quirks";

const docks = 7;
const { tam } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

const crossings = {
  paid: { label: "Buy it. " + String(fares.crowns) + " crowns.", reaction: "I’ll put the bunting up. It’s one flag. It’s a good flag.", tone: "hop" },
  fish: { label: "We’ll load the fish.", reaction: "Four in the morning, then. Wear something you don’t like.", tone: "nod" },
  walk: { label: "We’ll walk round.", reaction: "Mind the tide. It won’t mind you.", tone: "sink" },
} as const;

function waysAcross({ crowns }: ActTwo) {
  return crowns >= fares.crowns ? ["paid", "fish", "walk"] as const : ["fish", "walk"] as const;
}

export const ferry: Choice = {
  ask: two => scene("The last ferry", exchange(docks, [me, alf, dot],
    [dot, "Dot Farthing. Last boat out, first boat back. The Penny used to pay me to wait for the last customer.", { [alf]: "off", [dot]: "nod" }],
    [me, "Who was the last customer?", { [alf]: "off" }],
    [dot, "I’m not to say. She always had a tin under her arm.", { [alf]: "off", [dot]: "lean" }],
    [dot, "Salt flats, Saturday. Buy the crossing and I’ll take half the ward with you. Or load my fish, and the team goes free. That’s a day of yours.", { [alf]: "off", [dot]: "nod" }],
    [alf, "Or there’s the road. It goes right round. We’d lose a day next week, sleeping it off.", { [alf]: "sink" }],
    [dot, "It’s all the same water, love. What’ll it be?", { [dot]: "lean" }, undefined, waysAcross(two).map(way => crossings[way])],
  )),
  settle: (two, pick) => {
    const way = waysAcross(two)[pick] ?? "walk";
    const next: ActTwo = { ...two, flags: { ...two.flags, ferry: way } };
    return way === "paid" ? entered(next, [line("Dot’s ferry, with half the ward", { crowns: -fares.crowns, supporters: fares.supporters })]) : next;
  },
};

export const landing = scene("The old landing", exchange(docks, [me, dot, tam],
  [dot, "Tickets. No, I tear them. I keep half. That’s how I know who’s still to come home.", { [tam]: "off", [dot]: "nod" }],
  [tam, "That’s Lug’s dad, by the rail. He’s done a night shift and come to watch the Witches. He just likes it.", { [dot]: "off", [tam]: "lean" }],
  [tam, "He says he can’t do your steps with his knees. I told him about the other way. The landing under the Basin.", { [dot]: "off" }],
  [me, "What landing?", { [dot]: "off", [me]: "startle" }],
  [tam, "Where the path comes out. You can see it from the bench. I’ve seen it for weeks.", { [dot]: "off", [tam]: "hop" }],
  [dot, "That’s my landing. I’ve a right of way on it. On paper. With a stamp.", { [tam]: "startle", [dot]: "nod" }],
  [me, "Does anybody know that?"],
  [dot, "Nobody’s ever asked.", { [dot]: "lean" }],
));
