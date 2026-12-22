import type { ActTwo } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { entry } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { pointsFor } from "./league";
import { building, promotionPoints } from "./ledger";
import { alf, dot, hester, ida, lug, portraits, ref } from "./portraits";
import { pair, practice, side } from "./practice";
import { entered, line } from "./quirks";
import type { StoryDrive } from "./stories";

const [penny, basin] = [1, 2];
const { kit } = portraits;
const qualifiers = 4;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

export function points({ fixtures = [] }: Pick<ActTwo, "fixtures">) {
  return fixtures.slice(0, qualifiers).reduce((sum, { us, them }) => sum + pointsFor(us, them), 0);
}

export function qualified(two: Pick<ActTwo, "fixtures">) {
  return points(two) >= promotionPoints;
}

function carriers({ club }: ActTwo) {
  return pair(club, ["ash"], ["wick", "minn", "pip", "tam"]);
}

const carried: Record<"won" | "lost", Line[]> = {
  won: [
    [dot, "That’s goods, that is. I’ll stamp it.", { [dot]: "hop" }],
    [ref, "I saw it come up. I’m writing it down twice.", { [ref]: "nod" }],
  ],
  lost: [
    [dot, "They’ve had it off you. It still came up the path, mind.", { [dot]: "lean" }],
    [ref, "Goods were carried. It doesn’t say how far.", { [ref]: "nod" }],
  ],
};

export const towpath: StoryDrive = {
  before: two => {
    const [first, second] = carriers(two);
    return scene("The towpath", exchange(basin, [me, ref, dot],
      [ref, "There’s a new page. ‘A road to each way in.’ I read it to the end this time.", { [dot]: "off", [ref]: "nod" }],
      [me, "It’s a path. It isn’t a road.", { [dot]: "off", [me]: "sink" }],
      [ref, "‘Or a public right of way.’ It’s in the small writing. I don’t think the chair got that far.", { [dot]: "off", [ref]: "hop" }],
      [dot, "That’s mine. It’s got a stamp.", { [dot]: "nod" }],
      [ref, "It has to be in use. Goods must come up it. It’s a very old rule. A ball would do.", { [ref]: "lean" }],
      [dot, "Mind the culvert. The Ink Eaters think it’s theirs. Three turns, end to end. Who’s carrying?", { [dot]: "lean" }, undefined, [
        { label: first.name + " carries it.", reaction: "Shoulders in. It’s narrow by the grating.", tone: "nod" },
        { label: second.name + " carries it.", reaction: "Quick, then. Before they count you.", tone: "lean" },
      ]],
    ));
  },
  after: (_, outcome) => scene("The towpath", exchange(basin, [me, ref, dot], ...carried[outcome])),
  drive: (run, two, call) => {
    const lead = entry(carriers(two), call);
    const rivals = side({ name: "Ink Eaters", roster: R.SKAVEN, players: ["Blot", "Nib", "Smudge", "Quire"], colours: { primary: 0x23_1f_3a, secondary: 0xa8_a2_c4 } });
    return { ...practice(run, two, { lead, turns: 3, mates: 3, rivals, ground: "gutter-sewer" }), task: "The towpath · " + lead.name + " has the ball. Three turns to score." };
  },
  settle: (two, outcome) => {
    if (outcome === "lost") return two;
    const ground = two.ground ?? { towpath: 0 };
    return ground.towpath < building.towpathDays
      ? { ...two, ground: { ...ground, towpath: ground.towpath + 1 } }
      : entered(two, [line("Goods up the towpath", { crowns: building.goods })]);
  },
};

const hired: Line[] = [
  [kit, "I’m playing for the Ink Eaters. Only today. They had a shirt over.", { [ida]: "off", [kit]: "quiet" }],
  [me, "Did your dad fix it?", { [ida]: "off", [me]: "lean" }],
  [kit, "No. He asked me to sign for him again. I said no again. This is eight crowns and the ferry home.", { [ida]: "off" }],
  [ida, "I’ve collected the eight. He’d only lose it.", { [ida]: "nod" }],
  [kit, "I’ll be on your left. I thought you’d want to know.", { [kit]: "nod" }],
];

const ours: Line[] = [
  [kit, "The Ink Eaters asked me to play for them. Only today. Eight crowns.", { [ida]: "off" }],
  [me, "What did you say?", { [ida]: "off", [me]: "lean" }],
  [kit, "I said I’d already got a shirt. It felt good. Can I say it again?", { [ida]: "off", [kit]: "fired" }],
  [ida, "I’d have taken the eight.", { [ida]: "nod" }],
];

export function winger({ flags }: ActTwo) {
  return scene("A shirt over", exchange(penny, [kit, ida, me], ...(flags.kit === "sent" ? hired : ours)));
}

function missing({ ground }: ActTwo) {
  return building.towpathDays - (ground?.towpath ?? 0);
}

export function hangTheGate(two: ActTwo) {
  const days = missing(two);
  return scene("After the shift", exchange(basin, [hester, lug, me],
    [lug, "Evening. We’ve come straight off the shift. Where do you want it?", { [hester]: "off", [lug]: "nod" }],
    [me, days > 0 ? "The path’s not finished." : "The path’s done. It only wants a gate.", { [hester]: "off" }],
    [lug, days > 0 ? "It will be by the morning. You can owe us " + (days === 1 ? "a day" : "two days") + " of yours." : "That’s the easy bit. We brought the hard bit as well. We’ll take it home.", { [hester]: "off", [lug]: "lean" }],
    [hester, "Put me on the stretcher.", { [hester]: "nod" }],
    [hester, "Straight through. I’ve still got my hat on.", { [hester]: "hop" }],
    [me, "Have we passed?"],
    [hester, "I’m alive. I’ll put it in longer words.", { [hester]: "nod" }],
  ));
}

export function gateHung(two: ActTwo): ActTwo {
  return { ...two, ground: { ...two.ground, towpath: building.towpathDays, owed: missing(two) } };
}

export function count(two: ActTwo) {
  const total = String(points(two));
  const words: Line[] = qualified(two) ? [
    [ref, total + " points. That goes straight to the final. You’ve got a week off.", { [ref]: "hop" }],
    [alf, "A week off. I’ll wash everything. I’ll wash the ball.", { [alf]: "nod" }],
    [me, "Who’s hosting?"],
    [ref, "The Lamplighters. He booked it before you’d finished playing.", { [ref]: "sink" }],
  ] : [
    [ref, total + " points. " + String(promotionPoints) + " goes straight through. You’ll play the Gatekeepers for the other place.", { [ref]: "sink" }],
    [me, "Where?"],
    [ref, "Theirs. And you have to win. A draw’s no good to anybody.", { [ref]: "nod" }],
    [alf, "They’ll remember that queue.", { [alf]: "sink" }],
  ];
  return scene("The count", exchange(penny, [me, ref, alf], ...words));
}
