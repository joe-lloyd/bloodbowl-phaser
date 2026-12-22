import type { Voucher } from "../../../boundary/careerActTwo";
import { exchange, me, type Line, type Scene } from "../story";
import { entry } from "../squad";

const [nell, alf, minn, ash] = [7, 12, 13, 14];
const [penny, sluice, ward] = [1, 2, 6];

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

const receipts: readonly (readonly [string, string])[] = [
  ["‘Received with thanks. Mr Venn sends none. T.’", "Put it with the others."],
  ["‘Paid in full. One coin was warm. I’d rather not know. T.’", "Then don’t ask."],
  ["‘Received. You’re the only tenant who pays on the day. It makes the others look bad. T.’", "Tell him we’re sorry."],
  ["‘Paid. The assessors wanted to come in. I told them you’d been good. T.’", "We have been good."],
];

const seizures: readonly (readonly [string, string])[] = [
  ["‘Short. I’ve taken the spare ball. A team re-roll, I believe you call it. T.’", "Then nobody drop the ball on Saturday."],
  ["‘Short this week. The assessors took the ball bag. You’ll have it back after Saturday. T.’", "He’s left us the ball, at least."],
];

export function rentScene(week: number, paid: boolean): Scene {
  const [note, reply] = entry(paid ? receipts : seizures, week % (paid ? receipts.length : seizures.length));
  return {
    title: "Rent day", task: "", answers: [],
    words: exchange(penny, [me, alf],
      [alf, "Tallow’s been. He left a note under the tin. " + note, { [alf]: paid ? "nod" : "sink" }],
      [me, reply],
    ),
  };
}
