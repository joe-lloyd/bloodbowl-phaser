import type { Voucher } from "../../../boundary/careerActTwo";
import { exchange, me, type Line, type Scene } from "../story";
import { entry } from "../squad";
import { alf, len, portraits, tallow } from "./portraits";

const { nell, minn, ash } = portraits;
const [penny, sluice, market, ward] = [1, 2, 4, 6];

interface Visit {
  actor: number;
  place: number;
  ask: (name: string) => string;
  answer: (name: string) => string;
  settle: (name: string, rival: string) => string;
}

const visits: Record<Voucher, Visit> = {
  ash: {
    actor: ash, place: ward,
    ask: name => "What do you make of " + name + "?",
    answer: name => name + " came to every trial and stayed for the laps, not the soup. I’ll stand by that.",
    settle: (name, rival) => name + " and " + rival + " shook hands. I held both hands till they did.",
  },
  minn: {
    actor: minn, place: sluice,
    ask: name => "You know " + name + "?",
    answer: name => "I know what " + name + " owes and who to. It isn’t much. I’d sign them.",
    settle: (name, rival) => name + " and " + rival + " had words. I had more. It’s done.",
  },
  nell: {
    actor: nell, place: penny,
    ask: name => name + " drinks in here?",
    answer: () => "Pays on the night and doesn’t sing. In the Penny that’s a reference.",
    settle: (name, rival) => name + " and " + rival + " can have it out in my yard or not at all. They chose not at all.",
  },
};

export function visitScene(by: Voucher, name: string, rival: string | undefined): Scene {
  const { actor, place, ask, answer, settle } = visits[by];
  const first = name.split(" ", 1)[0] ?? name;
  const lines: Line[] = [[me, ask(first)], [actor, answer(first), { [actor]: "lean" }]];
  if (rival !== undefined) lines.push([actor, settle(first, rival), { [actor]: "nod" }]);
  return { title: "A friend’s word", task: "", answers: [], words: exchange(place, [me, actor], ...lines) };
}

const shiftTalk: readonly ((name: string) => Line[])[] = [
  name => [
    [me, "Can you do without " + name + " on Sunday?"],
    [len, "Everybody wants a night off. My wife’s on nights. She’s asked me to say she asked first.", { [len]: "sink" }],
    [len, "I’ll swap them with a lad who wants the extra. Nell gave me my first job. I dropped it. She kept me on.", { [len]: "lean" }],
  ],
  name => [
    [me, name + ", this time. If you can."],
    [len, "It’s only a pencil line. I’ve got two pencils.", { [len]: "nod" }],
    [len, "Baby stood up on Tuesday. I’m told it was very good.", { [len]: "sink" }],
  ],
  name => [
    [me, "I’ve come about " + name + "."],
    [len, "You’ve come about somebody every week. I’d hate to work for the other fellow.", { [len]: "lean" }],
    [len, "Done. Tell them to go home and lie down.", { [len]: "nod" }],
  ],
];

export function swapScene(name: string, visit: number): Scene {
  return { title: "The foreman", task: "", answers: [], words: exchange(market, [me, len], ...entry(shiftTalk, visit % shiftTalk.length)(name)) };
}

const receipts: readonly (readonly [string, string])[] = [
  ["‘Received with thanks. Mr Venn sends none. T.’", "Put it with the others."],
  ["‘Paid in full. One coin was warm. I’d rather not know. T.’", "Then don’t ask."],
  ["‘Received. You’re the only tenant who pays on the day. It makes the others look bad. T.’", "Tell him we’re sorry."],
  ["‘Paid. The assessors wanted to come in. I told them you’d been good. T.’", "We have been good."],
];

const seizures: readonly (readonly Line[])[] = [
  [
    [tallow, "You’re short. I don’t mind. I’m paid by the seizure.", { [alf]: "off", [tallow]: "nod" }],
    [me, "What are you taking?", { [alf]: "off" }],
    [tallow, "The spare ball. A team re-roll, I believe you call it. You’ll have it back after the match.", { [tallow]: "lean" }],
    [alf, "Then nobody drop the other one on Saturday.", { [alf]: "sink" }],
  ],
  [
    [tallow, "Not all of it, then. The assessors are outside with a sack. They’re very gentle.", { [alf]: "off", [tallow]: "lean" }],
    [me, "Gentle with what?", { [alf]: "off", [me]: "startle" }],
    [tallow, "Your team re-roll. Mr Venn likes things returned, so you’ll see it again after Saturday.", { [tallow]: "nod" }],
    [alf, "He’s left us the ball, at least.", { [tallow]: "off", [alf]: "sink" }],
  ],
];

const firstRent: readonly Line[] = [
  [tallow, "It’s all here. You’d counted it already. I can tell by the string.", { [alf]: "off", [tallow]: "nod" }],
  [me, "Count it again if you like.", { [alf]: "off" }],
  [tallow, "I have. While you were saying that.", { [tallow]: "lean" }],
  [alf, "He’ll leave a note next time, he says. I’d sooner have the note.", { [tallow]: "off", [alf]: "nod" }],
];

function noted(week: number): Line[] {
  const [note, reply] = entry(receipts, week % receipts.length);
  return [
    [alf, "Tallow’s been. He left a note under the tin. " + note, { [tallow]: "off", [alf]: "nod" }],
    [me, reply, { [tallow]: "off" }],
  ];
}

function rentLines(week: number, paid: boolean): readonly Line[] {
  if (!paid) return entry(seizures, week % seizures.length);
  return week === 1 ? firstRent : noted(week);
}

export function rentScene(week: number, paid: boolean): Scene {
  return { title: "Rent day", task: "", answers: [], words: exchange(penny, [me, tallow, alf], ...rentLines(week, paid)) };
}
