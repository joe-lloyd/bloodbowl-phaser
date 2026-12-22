import { exchange, me, type Scene } from "../story";
import { rent } from "./ledger";
import { alf, portraits, ref, tallow } from "./portraits";

const [penny, changingRoom] = [1, 5];
const { ash } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

export const morningAfter: Scene = {
  title: "The morning after", task: "", answers: [],
  words: exchange(penny, [me, ash, alf],
    [alf, "Number one goes up over the bar. Nobody wears it again.", { [ash]: "off", [alf]: "nod" }],
    [me, "Six years to get that shirt. One morning to lose it to a nail.", { [ash]: "off", [me]: "sink" }],
    [ash, "You left your coat on the bar last night. The Penny nearly raffled it.", { [ash]: "lean" }],
    [me, "Are the names still in the lining?"],
    [ash, "Every one. Spring trials start tomorrow. Half the ward wants a shirt.", { [ash]: "fired" }],
    [alf, "Then I’ll want more nails.", { [alf]: "nod" }],
  ),
};

export const letter = scene("The letter", exchange(changingRoom, [me, ref, alf],
  [ref, "Good morning. I’m the league’s clerk now. They’ve given me a desk. I check it for sacks.", { [alf]: "off", [ref]: "nod" }],
  [me, "You’ve come all this way to deliver a letter?", { [alf]: "off" }],
  [ref, "I’ve stopped trusting couriers. City League, Second Division. Low Ward has a place.", { [alf]: "off", [ref]: "hop" }],
  [alf, "I’d better wash the shirts.", { [alf]: "startle" }],
  [ref, "Eight clubs. You play each of the others once. Three points for a win, one for a draw. There’s a table. It’s very neat.", { [ref]: "lean" }],
  [me, "How many do we need?"],
  [ref, "Seven must turn up. Carry eleven. You’ll see why after the first Saturday.", { [ref]: "nod" }],
  [me, "And if we haven’t got eleven?"],
  [ref, "Then you play with who you have. I only count. Judging was the old job."],
  [ref, "One more thing. Every club needs a ground, and yours is rented. Coach Venn bought all of them over the winter.", { [ref]: "sink", [me]: "startle" }],
  [me, "What with?"],
  [ref, "Six years of trial fees. I’ve seen the receipts.", { [ref]: "sink" }],
));

export const landlord = scene("The rent book", exchange(penny, [me, tallow, alf],
  [tallow, "Tallow. I keep Mr Venn’s rent book. Please don’t get up.", { [alf]: "off", [tallow]: "nod" }],
  [me, "I was standing.", { [alf]: "off" }],
  [tallow, "Six years I watched you count them, Coach. I count too. You’re eleven crowns short.", { [alf]: "off", [tallow]: "lean" }],
  [me, "Short of what?", { [alf]: "off", [me]: "startle" }],
  [tallow, "Of paying ahead. Most people are. So it’s " + String(rent) + " crowns a week. I call the day before you play.", { [tallow]: "nod" }],
  [alf, "And if it isn’t there?", { [alf]: "lean" }],
  [tallow, "Then I take a team re-roll for that match. You can’t buy it back. Some of your supporters will hear about it and stay at home.", { [tallow]: "lean" }],
  [me, "And the crowns go to Venn."],
  [tallow, "They go in the book. The book goes to Mr Venn. He’s saving up for something.", { [tallow]: "nod" }],
  [alf, "Never raised his voice once. I didn’t care for it.", { [tallow]: "off", [alf]: "sink" }],
));
