import { exchange, me, type Scene } from "../story";
import { alf, portraits } from "./portraits";

const { pip, nell, wick, minn, ash } = portraits;
const [penny, changingRoom, ward] = [1, 5, 6];

type Words = Scene["words"];

function scene(title: string, words: Words): Scene {
  return { title, words, task: "", answers: [] };
}

export const interludes: readonly Scene[] = [
  scene("Wash day", exchange(changingRoom, [me, alf],
    [alf, "Seven shirts went out. Six came back with both sleeves."],
    [me, "And the seventh?"],
    [alf, "I’ll find the other sleeve. Probably on someone.", { [alf]: "nod" }],
  )),
  scene("Sand in the till", exchange(penny, [me, pip, nell],
    [pip, "Sand in the till. Nobody in here has been near a beach but you lot.", { [nell]: "off", [pip]: "lean" }],
    [nell, "Then you’re sweeping it.", { [nell]: "lean" }],
  )),
  scene("Halfway", exchange(ward, [me, ash],
    [ash, "Three down, four to go. I’ve run out of hand.", { [ash]: "lean" }],
    [me, "Use the other one."],
    [ash, "That one’s for the Lamplighters.", { [ash]: "fired" }],
  )),
  scene("The walk back", exchange(penny, [me, wick, minn],
    [wick, "Their end has gas lamps. Ours has one candle and whoever’s holding it.", { [minn]: "off" }],
    [minn, "And I’m not blowing it out for you.", { [minn]: "lean" }],
  )),
  scene("Studs", exchange(changingRoom, [me, alf],
    [alf, "Studs are worn to the nail. I’ll want a crown."],
    [me, "You want a crown every week."],
    [alf, "And every week I’m right.", { [alf]: "nod" }],
  )),
  scene("One more", exchange(ward, [me, ash],
    [ash, "One fixture left. Then Lock Day.", { [ash]: "quiet" }],
    [me, "Then we find out what we own."],
    [ash, "The shirts. We own the shirts.", { [ash]: "nod" }],
  )),
];
