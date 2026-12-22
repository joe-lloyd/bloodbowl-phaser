import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { recruit } from "../squad";
import { exchange, kitFavour, me, type Line, type Scene } from "../story";
import type { Choice } from "./choices";
import { kitWelcome, pipsDebt, postage, throwFound } from "./ledger";
import { alf, portraits, tallow, venn, walter } from "./portraits";
import { entered, line } from "./quirks";

const [penny, pitch, changingRoom, ward] = [1, 3, 5, 6];
const { pip, ash, kit } = portraits;
const [debtTitle, door] = ["Pip’s book", "At the door"];
const together = new Intl.ListFormat("en-GB", { type: "conjunction" });

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

export function underTheLamps({ lost }: ActTwo) {
  const poached = lost.filter(({ cause, player }) => cause === "poached" && player !== undefined).map(({ name }) => name);
  const taken: Line[] = poached.length === 0 ? [] : [[venn, "You’ll know " + together.format(poached) + ". The colours suit.", { [walter]: "off", [venn]: "nod" }]];
  return scene("Under the lamps", exchange(pitch, [venn, walter, me],
    [venn, "The Lamplighters! I’ve bought them. They were going cheap, on account of the gas.", { [walter]: "off", [venn]: "lean" }],
    [me, "What do you want with another club?", { [walter]: "off" }],
    [venn, "Something to stand on at the Basin. It needs a team, I’m told. Now it has one.", { [walter]: "off", [venn]: "nod" }],
    ...taken,
    [venn, "And I’ve got him. All season. Not by the half hour.", { [walter]: "nod" }],
    [walter, "Big Walter. We’ve met. I do hope the ribs have knitted.", { [walter]: "lean" }],
    [me, "He’s paying you by the week?"],
    [walter, "He’s paying me. He won’t pay the postage.", { [walter]: "sink" }],
  ));
}

export const post: Choice = {
  ask: ({ crowns }) => scene("Postage due", exchange(changingRoom, [me, alf],
    [alf, "There’s a sack on the step. It’s from Big Walter. It’s apologies.", { [alf]: "lean" }],
    [me, "Who to?"],
    [alf, "Anybody he’s fallen on. ‘Dear Number Six, I think of your shoulder often.’ He’s drawn the shoulder.", { [alf]: "nod" }],
    [me, "Why has it come here?"],
    crowns >= postage
      ? [alf, "Venn won’t pay to send them. " + String(postage) + " crowns due, or it goes back.", { [alf]: "lean" }, undefined, [
        { label: "Pay it. Hand them round.", reaction: "I’ll read them out at training. He does a lovely sentence.", tone: "nod" },
        { label: "Send it back.", reaction: "He’ll carry it home himself, I expect. He carries everything.", tone: "sink" },
      ]]
      : [alf, "Venn won’t pay to send them, and we haven’t got " + String(postage) + " crowns. It’ll have to go back.", { [alf]: "sink" }],
  )),
  settle: (two, pick) => {
    const paid = pick === 0 && two.crowns >= postage;
    const next: ActTwo = { ...two, flags: { ...two.flags, post: paid ? "paid" : "returned" } };
    return paid ? entered(next, [line("Walter’s postage", { crowns: -postage })]) : next;
  },
};

function pipPlays({ club }: ActTwo) {
  return club.some(player => player.cast === "pip");
}

const pageTorn = scene(debtTitle, exchange(penny, [me, tallow],
  [tallow, "Pip owed " + String(pipsDebt) + " crowns when he died. Mr Venn thought the club might like to settle it.", { [tallow]: "nod" }],
  [me, "Do we have to?", { [me]: "sink" }],
  [tallow, "I told him the page had come out of the book.", { [tallow]: "lean" }],
  [tallow, "There. Now it has.", { [tallow]: "nod" }],
));

function book(crowns: number) {
  const price = String(pipsDebt) + " crowns";
  const terms: Line = crowns >= pipsDebt
    ? [tallow, "It’s for you to say, Coach. I’m paid either way.", { [tallow]: "nod" }, undefined, [
      { label: "Pay it. " + price + ".", reaction: "All facing the same way. Thank you.", tone: "nod" },
      { label: "Tell them. One goal.", reaction: "Sensible. Nobody need ever know.", tone: "lean" },
    ]]
    : [tallow, "You haven’t got " + price + ". I looked. So it will have to be the goal.", { [tallow]: "nod" }];
  return scene(debtTitle, exchange(penny, [pip, tallow, me],
    [tallow, "I’ve bought Pip’s book. Everything he owes, in one place. It was going cheap.", { [tallow]: "nod" }],
    [pip, "I was winning it back. I had a system.", { [pip]: "sink" }],
    [me, "How much?"],
    [tallow, price + ". Or he could tell the other side how you open on Saturday. I’d call that settled too.", { [tallow]: "lean" }],
    [pip, "They’d be a goal up before you’d sat down, Coach.", { [pip]: "sink" }],
    terms,
  ));
}

function debtPaid(two: ActTwo, pick: number) {
  return pick === 0 && two.crowns >= pipsDebt;
}

export const debt: Choice = {
  ask: two => pipPlays(two) ? book(two.crowns) : pageTorn,
  answer: (two, pick) => {
    if (!pipPlays(two)) return;
    const words: Line[] = debtPaid(two, pick) ? [
      [pip, "Nobody’s ever paid one of mine off. They mostly wait outside.", { [pip]: "startle" }],
      [me, "No more bets.", { [me]: "lean" }],
      [pip, "I’d have given you a hundred to one on that. No. Stopped. This is me, stopped.", { [pip]: "hop" }],
    ] : [
      [pip, "I’ve told them. They wrote it down. They said thank you.", { [pip]: "sink" }],
      [me, "Then we start a goal down. Who else knows?", { [me]: "sink" }],
      [pip, "Nobody. Only people who’ve met me.", { [pip]: "nod" }],
    ];
    return scene(debtTitle, exchange(penny, [pip, me], ...words));
  },
  settle: (two, pick) => {
    if (!pipPlays(two)) return two;
    const paid = debtPaid(two, pick);
    const next: ActTwo = { ...two, flags: { ...two.flags, pip: paid ? "paid" : "thrown" } };
    return paid ? entered(next, [line("Pip’s debt", { crowns: -pipsDebt })]) : next;
  },
};

const kitPlayer: ClubPlayer = {
  id: "cast:kit", name: "Kit", number: 10, roster: R.HUMAN, cast: "kit", position: recruit(R.HUMAN).positionName,
  spp: 0, advancements: 0, skills: [], promoted: false, out: 0,
};

const welcomed: Line[] = [
  [alf, "Some of them have turned their stools to the wall.", { [alf]: "sink" }],
  [me, "They’ll turn round when he scores."],
  [alf, "He’s cut the cake. He’s given me the corner.", { [alf]: "nod" }],
];

const turnedAway: Line[] = [
  [alf, "He’s gone. He left the cake.", { [alf]: "sink" }],
  [me, "Lemon?", { [me]: "sink" }],
  [alf, "Skin and all.", { [alf]: "nod" }],
];

function owed(run: Career) {
  return kitFavour(run.results[0]);
}

export const kitArrives: Choice = {
  ask: (_, run) => scene(door, exchange(penny, [kit, alf, me],
    [kit, "Hello. I’ve got a bag. And a cake.", { [alf]: "off", [kit]: "quiet" }],
    [me, "What happened?", { [alf]: "off", [me]: "lean" }],
    [kit, "Dad wanted me in the box on Saturdays, waving. I said I’d sooner play.", { [alf]: "off" }],
    [kit, "He said I could come home when I stop embarrassing him. I brought the cake so it wasn’t wasted.", { [alf]: "off", [kit]: "quiet" }],
    [alf, "The ward won’t like it, Coach. It’s the name.", { [alf]: "lean" }],
    [kit, "I can’t do much about the name. " + (owed(run) ? "But I still owe you for that touchdown." : "I know you don’t owe me anything."), { [kit]: "nod" }, undefined, [
      { label: "Shirt ten’s clean. Come in.", reaction: "Ten! Dad bought me the last one. Nobody’s ever just given me one.", tone: "hop", mood: "fired" },
      { label: "Go home, Kit.", reaction: "Right. Yes. Would you like the cake anyway?", tone: "sink", mood: "quiet" },
    ]],
  )),
  answer: (_, pick) => scene(door, exchange(penny, [me, alf], ...(pick === 0 ? welcomed : turnedAway))),
  settle: (two, pick, run) => {
    if (pick !== 0) return { ...two, flags: { ...two.flags, kit: "sent" } };
    const signed: ActTwo = { ...two, club: [...two.club, kitPlayer], flags: { ...two.flags, kit: "signed" } };
    return entered(signed, [line("Kit Venn signed", { supporters: owed(run) ? kitWelcome.owed : kitWelcome.cold })]);
  },
};

const chalked = exchange(penny, [me, ash, alf],
  [alf, "It’s chalked up over the bar. ‘Ask Pip who told them.’", { [ash]: "off", [alf]: "sink" }],
  [me, "It was my call. Not his.", { [ash]: "off", [me]: "sink" }],
  [ash, "I know. They’ve handed their scarves in, some of them. I’d sooner have heard it from you.", { [ash]: "quiet" }],
);

const lastWeek = exchange(ward, [me, ash],
  [ash, "One fixture left. Then Lock Day.", { [ash]: "quiet" }],
  [me, "Then we find out what we own."],
  [ash, "The shirts. We own the shirts.", { [ash]: "nod" }],
);

export function oneMore({ flags }: ActTwo) {
  return scene("One more", flags.pip === "thrown" ? [...chalked, ...lastWeek] : lastWeek);
}

export function foundOut(two: ActTwo) {
  return two.flags.pip === "thrown" ? entered(two, [line("Pip’s goal came out", throwFound)]) : two;
}

const thrownRound = 5;

export function goalsGiven({ act, flags }: ActTwo, { round }: { round: number }) {
  return act === undefined && flags.pip === "thrown" && round === thrownRound ? 1 : 0;
}
