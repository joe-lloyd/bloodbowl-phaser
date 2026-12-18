import type { Career, Result } from "../../boundary/career";
import { triumph } from "./encounters";
import { hosts } from "./landmarks";
import { kitFavour, exchange, me, type Line, type Scene } from "./story";
import { entry } from "./squad";
import { days, playerLabel, venues, weekOf, type Stop, type Week } from "./week";

const [pip, venn, nell, wick, kit, walter, alf, minn, ash] = [5, 6, 7, 8, 9, 10, 12, 13, 14];

interface Wrap {
  place: number;
  cast: number[];
  win: Line[];
  loss: Line[];
}

const wraps: Partial<Record<Stop, Wrap>> = {
  Pip: { place: 1, cast: [me, pip, ash], win: [
    [pip, "Four turns and you held it. I had you at ten to one. I’ve just paid myself out of my own pocket.", { [pip]: "startle" }],
    [ash, "So you’re signed. That means no more bets on us.", { [ash]: "lean" }],
    [pip, "Signed. No bets on you. Venn, though. Venn’s a sure thing to lose his temper by Sunday.", { [pip]: "hop" }],
    [me, "Shirt four. Every time you go down, shout it. I’ll count you back in.", { [me]: "nod" }],
  ], loss: [
    [pip, "Ten to one and you came in at eleven. Best odds I’ve ever got right.", { [pip]: "hop" }],
    [me, "You said you’d sign, win or lose.", { [me]: "lean" }],
    [pip, "I did. Shirt four. I’ll run a book on you from the bench.", { [pip]: "nod" }],
    [ash, "He’s already chalked us over the bar. Ten to one.", { [ash]: "sink" }],
  ] },
  Wick: { place: 2, cast: [me, wick, minn], win: [
    [wick, "Parcel delivered. Crown’s clerk signed for it with his eyes shut.", { [wick]: "hop" }],
    [wick, "Thank you for the ride.", { [wick]: "nod", [minn]: "startle" }, "The parcel"],
    [minn, "Did it just say thank you?", { [minn]: "startle" }],
    [wick, "Fee’s paid. And Minn, take six. I wore it as a boy. You’re nobody’s spare now.", { [wick]: "lean" }],
    [minn, "I’m still washing it first.", { [minn]: "nod" }],
  ], loss: [
    [wick, "The parcel’s still with us. It isn’t happy about it.", { [wick]: "sink" }],
    [wick, "Sunday.", { [wick]: "hop", [me]: "startle" }, "The parcel"],
    [minn, "He’ll deliver it on Sunday. In front of Venn. With Venn’s name on it.", { [minn]: "lean" }],
    [me, "Then he signs. Shirt five. The parcel can sit on the bench.", { [me]: "nod" }],
  ] },
  Nell: { place: 4, cast: [me, nell, walter], win: [
    [walter, "Booked till half past, and you held. I’ll send Coach Venn a handwritten apology.", { [walter]: "nod" }],
    [nell, "That’s the market. I’m writing Sunday in the rent book.", { [walter]: "off", [nell]: "lean" }],
    [me, "In ink?", { [walter]: "off" }],
    [nell, "Pencil. Win on Sunday and I’ll go over it.", { [walter]: "off", [nell]: "nod" }],
  ], loss: [
    [walter, "Terribly sorry. Apologies to follow, handwritten. I’ve numbered them.", { [walter]: "nod", [me]: "sink" }],
    [nell, "I said I’d sign either way. I’m signing.", { [walter]: "off", [nell]: "lean" }],
    [nell, "The cocoa tin lives behind my bar now. Nobody carries it anywhere.", { [walter]: "off", [me]: "sink" }],
    [me, "Fair. Shirt seven’s yours.", { [walter]: "off", [me]: "nod" }],
  ] },
  Brass: { place: 0, cast: [me, kit, alf], win: [
    [alf, "Brass passed. Six years on that bench and he passed.", { [alf]: "startle" }],
    [kit, "He grinned like it hurt. I think it did.", { [kit]: "hop" }],
    [me, "Shirt two. Tell him passing’s allowed on Sunday.", { [me]: "nod" }],
    [alf, "He says he’ll think about it. That’s more words than he ever gave Venn.", { [alf]: "nod" }],
  ], loss: [
    [alf, "Never let go of it. Held it like it was the rent.", { [alf]: "sink" }],
    [kit, "He’s signing anyway. Says Sunday’s a sure thing.", { [kit]: "lean" }],
    [me, "I used to say that.", { [me]: "sink" }],
    [kit, "Then you two have plenty to talk about. Shirt two’s his.", { [kit]: "nod" }],
  ] },
  Crown: { place: 3, cast: [me, venn, ash], win: [
    [venn, "Kept out? It’s a friendly. Did nobody tell you it was a friendly?", { [venn]: "startle" }],
    [ash, "Kit’s stopped waving.", { [ash]: "hop" }],
    [me, "Last drive. They’ll come at us with everything now.", { [me]: "lean" }],
  ], loss: [
    [venn, "Half-time. Kit scored, Kit waved. I’ve asked the clerk to count your fee into my hat.", { [venn]: "lean", [me]: "sink" }],
    [ash, "We’re still on our feet. Count us, Coach.", { [ash]: "lean" }],
    [me, "Seven. One drive left.", { [me]: "nod" }],
  ] },
};

const together = new Intl.ListFormat("en-GB", { type: "conjunction" });

function limping(w: Week, hurt: number[]) {
  const others = hurt.filter(n => n !== 1).map(n => playerLabel(w, n) ?? "#" + String(n));
  const who = hurt.includes(1) ? [...others, "I"] : others;
  if (who.length > 1) return together.format(who) + " are limping.";
  return who[0] === "I" ? "I’m limping." : together.format(who) + " is limping.";
}

function losses(r: Result, stop: Stop): Line[] {
  if (r.dead.length === 0) return [];
  const plural = r.dead.length > 1;
  const close = plural ? "Leave the shirts on their pegs. The docks will fill them." : "Leave the shirt on its peg. The docks will fill it.";
  return [
    [ash, together.format(r.dead.map(d => d.name)) + " didn’t get up.", { [ash]: "sink" }],
    [me, stop === "Crown" ? "Then we finish it for them." : close, { [me]: "sink" }],
  ];
}

function injuries(run: Career, stop: Stop, r: Result): Line[] {
  if (r.hurt.length === 0) return [];
  const rest = stop === "Crown" ? " They sit out the last drive." : " Two days out, unless we pay the infirmary.";
  return [[minn, limping(weekOf(run), r.hurt) + rest, { [minn]: "lean" }]];
}

function standing(stop: Stop, r: Result) {
  const shirt = hosts[stop];
  return stop === "Crown" || r.dead.every(d => d.number !== shirt);
}

function scenes({ run, stop, r, wrap }: { run: Career; stop: Stop; r: Result; wrap: Wrap }) {
  const host = standing(stop, r) ? exchange(wrap.place, wrap.cast, ...(triumph(stop, r) ? wrap.win : wrap.loss)) : [];
  const after = [...losses(r, stop), ...injuries(run, stop, r)];
  return [...host, ...(after.length > 0 ? exchange(wrap.place, [me, ash, minn], ...after) : [])];
}

export function debrief(run: Career): Scene | undefined {
  const w = weekOf(run);
  const r = run.results.at(-1);
  const stop = run.results.length > 5 ? "Crown" : w.calendar.at(-1);
  const wrap = stop && wraps[stop];
  if (!run.week || !r || !stop || !wrap || run.results.length > 6) return;
  const day = stop === "Crown" ? 6 : w.day - 1;
  const whistle = stop === "Crown" ? " · Half-time" : " · Full time";
  return { title: entry(days, day) + " · " + venues[stop] + whistle, words: scenes({ run, stop, r, wrap }), task: "", answers: [] };
}

function goalLabel(met: boolean) {
  return met ? "Goal met" : "Goal missed";
}

export function report(result: Result, trial: boolean) {
  const side = { us: "Won", them: "Lost", draw: "Draw" };
  const notes: string[] = [trial ? "Trial · " + side[result.side] : side[result.side]];
  if (result.objective) notes.push(goalLabel(result.objective.met));
  if (result.scorer) notes.push(result.scorer + " scored");
  if (trial && kitFavour(result)) notes.push("+1 re-roll on the fish market return drive");
  if (trial && result.side !== "us") notes.push("+1 re-roll at the pub");
  for (const d of result.dead) notes.push(d.name + " died");
  for (const n of result.hurt) notes.push("#" + String(n) + " injured");
  return notes.join(" · ");
}
