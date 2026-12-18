import type { Career, Result } from "../../boundary/career";
import { exchange, kitFavour, me, type Scene } from "./story";
import { options } from "./roadStory";
import { entry } from "./squad";
import { days, playerLabel, venues, weekOf, type Stop, type Week } from "./week";

const [pip, venn, nell, wick, kit, walter, alf, minn, ash] = [5, 6, 7, 8, 9, 10, 12, 13, 14];
type Words = Scene["words"];
type Visit = (run: Career, w: Week) => [task: string, words: Words];

function reveal(trial: Result): [string, string] {
  const favour = kitFavour(trial);
  if (favour) return ["Touchdown, Kit! Just as I drew it. Shame about the suspense. I signed him yesterday.", "I knew. Sorry. You still gave me that one, so I owe you. I’m writing it down."];
  if (trial.side === "us") return ["Selfish finish. Didn’t matter. I signed Kit yesterday.", "I knew. Lovely finish, though. Didn’t change a thing, did it?"];
  return ["No goal for you? Didn’t matter. I signed Kit yesterday.", "I knew. I did think you’d at least make it interesting."];
}

export function supper(run: Career): Scene {
  const [crowing, sorry] = reveal(entry(run.results, 0));
  const words = [
    ...exchange(0, [me, kit, venn],
      [venn, crowing, { [kit]: "quiet", [venn]: "lean" }],
      [me, "Then what were my twelve crowns for?", { [me]: "startle" }],
      [venn, "Chalk. Lamps. My afternoon. Fees are non-refundable. It says so on the receipt I’m not giving you.", { [venn]: "nod" }],
      [kit, sorry, { [venn]: "off" }],
      [venn, "Open fixture here on Sunday. Walk out seven and the league pays an appearance fee. You’ve got three. Counting you, which nobody does.", { [kit]: "off", [venn]: "lean" }],
    ),
    ...exchange(1, [me, ash, minn],
      [minn, "Tin’s empty. I counted it twice, then I counted the lid.", { [ash]: "quiet" }],
      [minn, "So what happened at Crown? The true bit.", { [minn]: "lean" }, undefined,
        options(["Venn rigged it.", "He didn’t lift the tin off our shelf, though, did he?"], ["I bet the rent and lost.", "Right. First true thing you’ve said since Thursday."])],
      [me, "Seven on Sunday pays the rent. We’re three."],
      [ash, "Pip’s downstairs. We don’t even need shoes.", { [ash]: "hop" }],
      [minn, "Pip takes bets on us. That’s not a friend."],
      [me, "Then it’s Wick."],
      [minn, "I didn’t say Wick. I’d sooner eat the bowl.", { [minn]: "sink" }],
      [ash, "She knows the way, though. Give me your hand, Coach. First arrow’s Monday.", { [ash]: "nod" }],
    ),
  ];
  return { title: "1 · Non-refundable", words, task: "Seven fit at Sunday’s kick-off. You, Ash and Minn finish Sunday alive.", answers: [] };
}

const visits: Record<Stop, Visit> = {
  Pip: run => ["Four turns. Score, or hold the ball at the whistle.", exchange(1, [me, pip, ash],
    [pip, "Pip. I run the book. Coach Venn was in at breakfast. Twenty crowns says you don’t walk out seven.", { [pip]: "hop" }],
    [me, "He’s betting against us with our own rent.", { [me]: "startle" }],
    [pip, "Lovely clean coins. I’ll lay you ten to one on Sunday if you want them back.", { [pip]: "lean" }],
    [ash, run.week?.honest ? "No bets. You promised. No more sure things." : "You said Venn took it. Don’t hand him the rest.", { [ash]: "lean" }],
    [pip, "Everyone in this pub is a sure thing until the whistle. Yard’s out back. Mind the barrels.", { [pip]: "nod" }],
  )],
  Wick: () => ["Five turns. Wick (#5) starts with the parcel. Score with him.", exchange(2, [me, wick, minn],
    [wick, "Locks open in five turns. I carry the parcel, I cross the line, you get a courier."],
    [minn, "He means you carry him. And I’m not his spare.", { [minn]: "lean" }],
    [wick, "You wore my number the winter I had the pox. Spare.", { [wick]: "nod", [minn]: "sink" }],
    [me, "Who’s the parcel for?"],
    [wick, "Crown Academy. Signed for by Coach Venn. He tips in receipts.", { [wick]: "lean" }],
    [wick, "Bite him.", { [wick]: "hop", [me]: "startle" }, "The parcel"],
  )],
  Nell: run => ["Three turns. Keep Walter’s team out.", exchange(4, [me, nell, walter],
    [nell, run.week?.honest ? "Ash told me where the rent went. I don’t mind empty pockets. I mind being last to know. I wasn’t." : "Venn took the rent, did he? Minn says you carried it to him.", { [walter]: "off" }],
    [walter, "Big Walter. A Coach Venn paid my carriage to be here. He sends his regards. I’ve written them down.", { [walter]: "lean", [me]: "startle" }],
    [me, "He hired a star to stop a pub team?"],
    [walter, "Booked till half past. I send a handwritten apology for every fracture. Do mind the dressing gown.", { [walter]: "nod" }],
    [nell, "Three turns. Hold them and I sign. I’ll stand next to you for this one.", { [walter]: "off", [nell]: "lean" }],
  )],
  Brass: run => ["Four turns. Brass (#2) has the ball. Complete a pass or hand-off.", exchange(0, [me, kit, alf],
    [kit, "Dad’s at the bank paying in your rent. Gate’s open. Brass got cut too. He wants a word.", { [alf]: "off", [kit]: "lean" }],
    [alf, "Brass says he doesn’t pass. Passing is how you end up on a bench for six years.", { [kit]: "off", [alf]: "lean" }],
    [me, "I sat six years on that bench. Never passed once. Ask me how that went.", { [kit]: "off", [me]: "sink" }],
    [alf, "He reckons Sunday’s a sure thing. You two ought to get along.", { [kit]: "off", [alf]: "nod" }],
    [kit, kitFavour(run.results[0]) ? "I owe you a secret about Dad’s defence. Come and find me at half-time on Sunday." : "Get him to pass and I’ll eat Mum’s cake. All of it. Lemon skin and all.", { [kit]: "hop" }],
  )],
  Training: (_, w) => ["+1 re-roll on each Sunday drive.", exchange(1, [me, minn, ash],
    [minn, "We’ve got the yard till the dray comes. Break a barrel and I’m putting it on your tab.", { [minn]: "lean" }],
    [ash, w.drills ? "Second play. Leave my hand clean this time. I’ll pick my own block." : "Draw me Sunday’s play. Big arrows. Venn reads upside down.", { [ash]: "hop" }],
    [me, "Every time you go down, shout your number. I’ll count you back in."],
    [ash, "Only if you stop saying sure thing.", { [ash]: "nod" }],
  )],
  Treatment: (_, w) => ["Heal every injured player.", exchange(6, [me, minn, ash],
    [me, [...w.injured.keys()].map(n => playerLabel(w, n)).join(" and ") + ". Infirmary. Now.", { [me]: "lean" }],
    [minn, "They charge by the bandage. I’ve counted. Get everyone in the same bandage."],
    [ash, "Venn’s name is on the new wing. Paid for with trial fees.", { [ash]: "sink" }],
    [me, "Then we’re only borrowing it back.", { [me]: "nod" }],
  )],
  Recruit: (run, w) => {
    const n = [...w.missing][0] ?? 0;
    const lost = run.results.flatMap(r => r.dead).findLast(d => d.number === n)?.name ?? "the last one";
    return ["Sign a local for shirt " + String(n) + ".", exchange(7, [me, minn, ash],
      [minn, "Crown’s clerk was down at dawn. Signed every docker with two thumbs."],
      [ash, "There’s one left. He’s asleep on a rope.", { [ash]: "lean" }],
      [me, "Wake him. Tell him he’s number " + String(n) + ". Tell him about " + lost + " after Sunday.", { [me]: "sink" }],
    )];
  },
  Crown: run => run.results.length > 5 ? finalDrive(run) : kickOff(),
};

function kickOff(): [string, Words] {
  return ["Three turns. Keep Crown out.", exchange(3, [me, venn, kit],
    [venn, "Seven. The clerk’s counted. Pity. I’d already spent your fee.", { [kit]: "off", [venn]: "lean" }],
    [me, "Count them again. They get back up.", { [kit]: "off", [me]: "lean" }],
    [kit, "Dad says three turns and walk it in. I’m to score, then wave.", { [venn]: "off", [kit]: "hop" }],
  )];
}

function finalDrive(run: Career): [string, Words] {
  const favour = kitFavour(run.results[0]);
  return ["Three turns. Score.", exchange(3, [me, kit, ash],
    [kit, favour ? "Dad never covers the left wing. That’s us square. You’re crossed out." : "Remember how you left me waiting on the wing? I’m on you all drive. Nothing personal. Bit personal.", { [ash]: "off", [kit]: favour ? "nod" : "lean" }],
    [me, favour ? "Write me back in. You’ll owe me again by teatime." : "Then you’re marking the wrong one.", { [kit]: "off", [me]: "lean" }],
    [ash, "Last arrow on my hand points at me. Tell the big ones to duck, Coach.", { [kit]: "off", [ash]: "fired" }],
  )];
}

export function encounter(run: Career, stop: Stop): Scene {
  const w = weekOf(run);
  const [task, words] = visits[stop](run, w);
  const half = run.results.length > 5 ? " · Last drive" : " · First half";
  return { title: entry(days, w.day) + " · " + venues[stop] + (stop === "Crown" ? half : ""), words, task, answers: [] };
}

type Rule = [won: (r: Result) => boolean, win: string, loss: string];
const outcomes: Partial<Record<Stop, Rule>> = {
  Pip: [r => r.side === "us", "Pip won’t take a bet on you now. He’s signed.", "Pip signs anyway, and chalks you at ten to one over the bar."],
  Wick: [r => r.side === "us" && r.number === 5, "Wick got paid, and gives Minn the number six he wore as a boy.", "Wick signs anyway. The parcel’s coming on Sunday."],
  Nell: [r => r.side !== "them", "Nell writes Sunday in the rent book. In pencil.", "Nell signs, then takes the cocoa tin behind the bar."],
  Brass: [r => r.objective?.met === true, "Brass passed. He grinned like it hurt.", "Brass never let go. He signs anyway and calls Sunday a sure thing."],
};

function judge([won, win, loss]: Rule, r: Result) {
  return won(r) ? win : loss;
}

export function triumph(stop: Stop, r: Result) {
  const rule = outcomes[stop];
  return rule ? rule[0](r) : r.side !== "them";
}

function service(w: Week, stop: Stop) {
  if (stop === "Training") return "Ash knows " + (w.drills > 1 ? "both plays" : "one play") + ". +" + String(w.drills) + " re-roll on each Sunday drive.";
  if (stop === "Treatment") return "Everyone walks out of the infirmary. Venn’s name is on the bandages.";
  return "A docker wakes up in shirt " + String([...w.locals].at(-1) ?? 0) + ".";
}

function sunday(r: Result) {
  return r.side === "them" ? "Crown scored. Kit waved." : "Crown kept out. Kit stopped waving.";
}

export function aftermath(run: Career) {
  const w = weekOf(run);
  const stop = run.results.length > 5 ? "Crown" : w.calendar.at(-1);
  const r = run.results.at(-1);
  if (!stop || !r) return "";
  const rule = outcomes[stop];
  if (stop !== "Crown" && !rule) return service(w, stop);
  const lost = r.dead.map(d => d.name).join(" and ");
  if (lost) return lost + " didn’t get up." + (rule ? " There’s work at the docks." : " " + sunday(r));
  const line = rule ? judge(rule, r) : sunday(r);
  const hurt = r.hurt.map(n => playerLabel(w, n)).join(", ");
  return hurt ? line + " Hurt: " + hurt + "." : line;
}
