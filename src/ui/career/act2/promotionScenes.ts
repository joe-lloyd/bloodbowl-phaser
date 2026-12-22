import type { ActTwo } from "../../../boundary/careerActTwo";
import type { Cue } from "../../../boundary/direction";
import { exchange, me, type Line, type Scene } from "../story";
import type { Stop } from "../week";
import { alf, portraits } from "./portraits";
import type { CastKey } from "./promotions";

const { pip, nell, wick, kit, minn, ash } = portraits;
const [yard, penny, sluice, changingRoom] = [0, 1, 2, 5];

export interface PromotionEvent {
  title: string;
  place: number;
  cast: number[];
  before: Line[];
  won: Line[];
  lost: Line[];
  aside?: { with: CastKey; lines: Line[] };
  task: string;
  turns: number;
  call?: string;
  stop?: Stop;
}

const arrows: Cue["answers"] = [
  { label: "Off your hand. You throw.", reaction: "Thrower. I see the pitch first anyway.", tone: "nod", mood: "fired" },
  { label: "Through them. You hit first.", reaction: "Blitzer. I was going to hit them either way.", tone: "hop", mood: "fired" },
];

const events: Partial<Record<CastKey, PromotionEvent>> = {
  ash: {
    title: "Which way the arrows point", place: changingRoom, cast: [me, ash, alf], turns: 3,
    task: "Ash’s call · Ash has the ball. Three turns to score.", call: "My call. Watch the arrows.",
    before: [
      [alf, "Two new shirts on the peg. One says Thrower, one says Blitzer. Both say three.", { [ash]: "off", [alf]: "nod" }],
      [ash, "You’ve drawn Saturday’s arrows again.", { [ash]: "lean" }],
      [me, "I always draw the arrows."],
      [ash, "Which way do the arrows point now? I’m the one running them.", { [ash]: "fired" }, undefined, arrows],
      [alf, "I’ll sew the word on tonight. Go and wear it first.", { [alf]: "nod" }],
      [ash, "One play. I call it, I run it. You watch.", { [ash]: "lean" }],
    ],
    won: [
      [ash, "Called it. Ran it. You can keep the pencil.", { [ash]: "hop" }],
      [me, "I’ll want it back for the arrows."],
      [alf, "Name’s going on tonight. Straight, for once.", { [alf]: "nod" }],
    ],
    lost: [
      [ash, "Called it wrong. I’ll call it better on Saturday.", { [ash]: "sink" }],
      [me, "You called it. That was the job."],
      [alf, "Name’s going on tonight either way. I’ve threaded the needle.", { [alf]: "nod" }],
    ],
  },
  brass: {
    title: "In front of Alf", place: yard, cast: [me, alf, ash], turns: 3, stop: "Brass",
    task: "Brass has the ball. Three turns. Complete a pass.",
    before: [
      [alf, "Brass has filled his bar. He says the bar’s wrong.", { [ash]: "off", [alf]: "lean" }],
      [me, "What does he want?"],
      [alf, "To keep running into people. I want him to throw one. To a teammate, on purpose.", { [ash]: "off", [alf]: "nod" }],
      [ash, "He says he doesn’t pass.", { [ash]: "lean" }],
      [alf, "He didn’t sign once, either. Get him out there. I’ll stand where he can see me.", { [alf]: "nod" }],
    ],
    won: [
      [alf, "He threw it. It went where he meant. I watched his face to be sure.", { [alf]: "startle" }],
      [ash, "He’s asked for the Thrower’s shirt in writing. Two words, both spelt wrong.", { [ash]: "hop" }],
      [me, "Give it to him. Shirt two, Thrower."],
    ],
    lost: [
      [alf, "Held on to it like it owed him money.", { [alf]: "sink" }],
      [ash, "He wants the shirt anyway. He says next time.", { [ash]: "lean" }],
      [me, "Then it’s his. Next time is Saturday."],
    ],
  },
  wick: {
    title: "Tallow’s box", place: sluice, cast: [me, wick, minn], turns: 2, stop: "Wick",
    task: "Wick has the ball. Two turns to score.",
    before: [
      [wick, "Tallow left a note at the gates. Two crowns to carry a box to the Lamplighters’ end. No questions.", { [minn]: "off", [wick]: "lean" }],
      [minn, "Two crowns is a month’s rent on a cupboard.", { [minn]: "lean" }],
      [wick, "I carried Crown’s parcel. I carried Venn’s. I’ve been legs for other people since I could run.", { [wick]: "quiet" }],
      [me, "And now?"],
      [wick, "Now I run for me. Tallow can carry his own box.", { [wick]: "fired" }],
      [wick, "Agreed.", { [wick]: "nod", [minn]: "startle" }, "The parcel"],
    ],
    won: [
      [wick, "Two turns. Nobody signed for it, because it was mine.", { [wick]: "hop" }],
    ],
    lost: [
      [wick, "Didn’t get there. Didn’t get paid by anyone, either. Feels better than it sounds.", { [wick]: "sink" }],
    ],
    aside: { with: "minn", lines: [
      [minn, "And when do I get a word on my shirt?", { [minn]: "lean" }],
      [wick, "After me. Nobody’s spare.", { [wick]: "nod" }],
    ] },
  },
  pip: {
    title: "Off the tables", place: penny, cast: [me, pip, nell], turns: 2,
    task: "Pip has the ball. Two turns to score.",
    before: [
      [pip, "Book’s shut. Debt’s settled. All I’ve got left to bet on is my own legs.", { [nell]: "off", [pip]: "lean" }],
      [nell, "He’s hopped on the tables since winter. Give him a stick with a spring in it and get him off them.", { [nell]: "lean" }],
      [me, "Can you land on the right side of the line?"],
      [pip, "I can land anywhere. Choosing is extra.", { [pip]: "hop" }],
    ],
    won: [
      [pip, "Straight over them. I’d have had that at twenty to one.", { [pip]: "hop" }],
      [nell, "You don’t bet any more.", { [nell]: "lean" }],
      [pip, "I said I’d have had it. Pogoer, shirt four.", { [pip]: "nod" }],
    ],
    lost: [
      [pip, "Went up fine. Came down in the wrong street.", { [pip]: "sink" }],
      [me, "You went up. That’s the job now."],
      [nell, "Off the tables, though.", { [nell]: "nod" }],
    ],
  },
  kit: {
    title: "The left wing", place: yard, cast: [me, kit, ash], turns: 2,
    task: "Kit has the ball. Two turns to score.",
    before: [
      [kit, "Dad had me run the left wing every week. Same route. He waved his hat when I got there.", { [ash]: "off", [kit]: "quiet" }],
      [ash, "Run it for us, then. Nobody’s waving a hat.", { [ash]: "lean" }],
      [kit, "Somebody should wave something."],
      [me, "I’ll wave the coat."],
    ],
    won: [
      [kit, "Same wing. It felt longer.", { [kit]: "hop" }],
      [ash, "That’s because you went the whole way.", { [ash]: "nod" }],
      [me, "Catcher, then. I waved the coat."],
    ],
    lost: [
      [kit, "I looked up for the hat. Lost a step.", { [kit]: "sink" }],
      [ash, "Next time look for the coat.", { [ash]: "lean" }],
      [me, "Catcher either way. Run it again on Saturday."],
    ],
  },
};

export function promotionEvent(cast: CastKey) {
  return events[cast];
}

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

export function beforeScene({ title, place, cast, before }: PromotionEvent): Scene {
  return scene(title, exchange(place, cast, ...before));
}

export function afterScene(event: PromotionEvent, outcome: "won" | "lost", { club }: Pick<ActTwo, "club">): Scene {
  const { title, place, cast, aside } = event;
  const extra = aside && club.some(player => player.cast === aside.with) ? aside.lines : [];
  return scene(title, exchange(place, cast, ...event[outcome], ...extra));
}
