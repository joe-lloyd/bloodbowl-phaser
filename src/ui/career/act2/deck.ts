import type { ClubPlayer } from "../../../boundary/careerActTwo";
import { SkillType as S } from "../../../types/Skills";
import { RosterName as R } from "../../../types/Team";

export type Temper = "Brash" | "Gentle" | "Gloomy" | "Chatty" | "Proud" | "Jittery";

export const quirks = {
  hero: { name: "Local hero", good: true },
  loyal: { name: "Loyal to a fault", good: true },
  stitcher: { name: "Stitcher", good: true },
  study: { name: "Quick study", good: true },
  crowd: { name: "Crowd-pleaser", good: true },
  job: { name: "Second job", good: true },
  ward: { name: "Knows the ward", good: true },
  book: { name: "Knows Venn’s book", good: true },
  price: { name: "Has a price", good: false },
  glass: { name: "Glass bones", good: false },
  glory: { name: "Glory hound", good: false },
  omens: { name: "Superstitious", good: false },
  gambler: { name: "Gambler", good: false },
  homesick: { name: "Homesick", good: false },
  lips: { name: "Loose lips", good: false },
  grudge: { name: "Grudge", good: false },
} as const;

export type Quirk = keyof typeof quirks;

export const trades = {
  docker: ["docker", S.STAND_FIRM],
  fishmonger: ["fishmonger", S.SURE_HANDS],
  sweep: ["chimney sweep", S.SURE_FEET],
  pickpocket: ["pickpocket", S.STRIP_BALL],
  bouncer: ["bouncer", S.WRESTLE],
  runner: ["runner", S.SPRINT],
  gravedigger: ["gravedigger", S.JUMP_UP],
  blocker: ["Crown reject", S.BLOCK],
  catcher: ["Crown reject", S.CATCH],
  ratter: ["rat-catcher", S.DIVING_TACKLE],
  lamplighter: ["lamplighter", S.FEND],
  drayman: ["drayman", S.THICK_SKULL],
  mudlark: ["mudlark", S.DIVING_CATCH],
  nightSoil: ["night-soil man", S.DIRTY_PLAYER],
  kennel: ["kennel hand", S.SHADOWING],
  coal: ["coal heaver", S.BREAK_TACKLE],
} as const;

export const races: Partial<Record<R, string>> = {
  [R.HUMAN]: "Human", [R.ORC]: "Orc", [R.GOBLIN]: "Goblin", [R.SKAVEN]: "Skaven",
  [R.DWARF]: "Dwarf", [R.ELVEN_UNION]: "Elf", [R.HALFLING]: "Halfling", [R.OGRE]: "Gnoblar",
};

export interface Card {
  id: string;
  name: readonly [string, string];
  kin: readonly (readonly [string, string])[];
  roster: R;
  trade: keyof typeof trades;
  temper: Temper;
  shown: Quirk;
  hidden: Quirk;
  want: string;
  fee: number;
  line: string;
  grudge?: NonNullable<ClubPlayer["cast"]>;
}

export const deck: readonly Card[] = [
  { id: "gravy", name: ["Gravy", "Hask"], kin: [["Mags", "sister"], ["Dunny", "cousin"]], roster: R.HUMAN, trade: "docker",
    temper: "Gloomy", shown: "hero", hidden: "glass", fee: 8,
    want: "A headstone for his gran with her name spelled right.", line: "I’ll wear his shirt. I’m not paying his debts." },
  { id: "sable", name: ["Sable", "Orrin"], kin: [["Wren", "sister"], ["Teo", "brother"]], roster: R.ELVEN_UNION, trade: "catcher",
    temper: "Proud", shown: "price", hidden: "book", fee: 14,
    want: "To score against Crown while Venn watches.", line: "I don’t need counting. I need the ball." },
  { id: "tuck", name: ["Little", "Tuck"], kin: [["Nib", "brother"], ["Soot", "cousin"]], roster: R.GOBLIN, trade: "sweep",
    temper: "Chatty", shown: "omens", hidden: "lips", fee: 3,
    want: "A bed with legs.", line: "Is it true you count everyone? Count me twice, I’m small." },
  { id: "mull", name: ["Mull", "Graddock"], kin: [["Grist", "brother"], ["Hob", "cousin"]], roster: R.ORC, trade: "bouncer",
    temper: "Brash", shown: "crowd", hidden: "glory", fee: 9,
    want: "His name on a brass plate on the Penny door.", line: "I throw people out of the Penny for a living. Point me at the other lot." },
  { id: "nettle", name: ["Nettle", "Skirr"], kin: [["Tansy", "sister"], ["Burr", "brother"]], roster: R.SKAVEN, trade: "ratter",
    temper: "Jittery", shown: "ward", hidden: "study", fee: 6,
    want: "For nobody to mention the irony.", line: "I catch rats. Yes. I know. Don’t." },
  { id: "haddie", name: ["Haddie", "Rusk"], kin: [["Cod", "brother"], ["Pearl", "aunt"]], roster: R.HUMAN, trade: "fishmonger",
    temper: "Chatty", shown: "job", hidden: "gambler", fee: 7,
    want: "A stall that isn’t downwind of the tannery.", line: "Slippery things are my trade. A ball’s nothing." },
  { id: "oxa", name: ["Oxa", "Brune"], kin: [["Hesk", "sister"], ["Old", "father"]], roster: R.ORC, trade: "drayman",
    temper: "Gentle", shown: "loyal", hidden: "glass", fee: 8,
    want: "Oats for Beetroot, the brewery horse, now they’ve retired him.", line: "Kicked by a horse every day for nine years. Your lot won’t be worse." },
  { id: "fingers", name: ["Fingers", "Mott"], kin: [["Thumbs", "brother"], ["Ninny", "cousin"]], roster: R.GOBLIN, trade: "pickpocket",
    temper: "Brash", shown: "study", hidden: "gambler", fee: 5,
    want: "To find out who took his purse, and how.", line: "I’ve had your purse twice while we talked. Sign me and I’ll stop." },
  { id: "kettle", name: ["Kettle", "Marsh"], kin: [["Pan", "brother"], ["Lally", "sister"]], roster: R.HUMAN, trade: "runner",
    temper: "Jittery", shown: "book", hidden: "lips", fee: 10,
    want: "To stop running slips for Venn’s men before they notice he reads them.", line: "I run the Crown bookies’ slips. I read every one." },
  { id: "ebb", name: ["Ebb", "Coldry"], kin: [["Fen", "brother"], ["Marrow", "uncle"]], roster: R.HUMAN, trade: "gravedigger",
    temper: "Gloomy", shown: "stitcher", hidden: "omens", fee: 6,
    want: "A season off from digging.", line: "I’ve climbed out of worse holes than a tackle." },
  { id: "grell", name: ["Grell", "Fennick"], kin: [["Lusk", "brother"], ["Morra", "sister"]], roster: R.ORC, trade: "lamplighter",
    temper: "Proud", shown: "grudge", hidden: "book", fee: 9, grudge: "wick",
    want: "His old lamp round back. Venn gave it to a Crown lad.", line: "Ten years with a pole. People keep their distance." },
  { id: "quill", name: ["Quill", "Vesk"], kin: [["Skit", "brother"], ["Vetch", "cousin"]], roster: R.SKAVEN, trade: "runner",
    temper: "Brash", shown: "glory", hidden: "study", fee: 8,
    want: "To beat the Crown post-boy in a fair race. Once.", line: "Fastest in the ward. Ask anyone. Ask quickly." },
  { id: "borri", name: ["Borri", "Coalbank"], kin: [["Hulda", "sister"], ["Grim", "cousin"]], roster: R.DWARF, trade: "coal",
    temper: "Gloomy", shown: "loyal", hidden: "grudge", fee: 11, grudge: "pip",
    want: "A pipe that draws properly.", line: "Eight sacks to a cart, twelve carts a day. Your lot are lighter." },
  { id: "pim", name: ["Pim", "Larder"], kin: [["Posy", "sister"], ["Dumpling", "cousin"]], roster: R.HALFLING, trade: "mudlark",
    temper: "Chatty", shown: "ward", hidden: "job", fee: 4,
    want: "Dry socks. Any socks.", line: "I find things in the river. Mostly boots. Once a ring." },
  { id: "scrap", name: ["Scrap", "Hobb"], kin: [["Bit", "brother"], ["Morsel", "cousin"]], roster: R.OGRE, trade: "kennel",
    temper: "Jittery", shown: "stitcher", hidden: "homesick", fee: 2,
    want: "For Nell to learn his name.", line: "I follow dogs about all day. I can follow a man." },
  { id: "slop", name: ["Slop", "Varn"], kin: [["Swill", "brother"], ["Ma", "mother"]], roster: R.ORC, trade: "nightSoil",
    temper: "Gentle", shown: "crowd", hidden: "lips", fee: 5,
    want: "A hot bath that somebody else pays for.", line: "Nobody stands near me in a ruck. You’ll see why." },
  { id: "corran", name: ["Corran", "Vale"], kin: [["Esme", "sister"], ["Hal", "brother"]], roster: R.HUMAN, trade: "blocker",
    temper: "Proud", shown: "price", hidden: "grudge", fee: 13, grudge: "brass",
    want: "To flatten a Lamplighter in front of Venn.", line: "Venn said I hit too hard for gentlemen. You’re not gentlemen." },
  { id: "wort", name: ["Wort", "Galley"], kin: [["Burdock", "brother"], ["Sorrel", "sister"]], roster: R.GOBLIN, trade: "kennel",
    temper: "Brash", shown: "gambler", hidden: "ward", fee: 4,
    want: "A dog of his own. Not one of the Crown kennel’s.", line: "Dogs like me. People less. We’ll see about you." },
  { id: "ketch", name: ["Ketch", "Moller"], kin: [["Linny", "sister"], ["Granny", "grandmother"]], roster: R.SKAVEN, trade: "pickpocket",
    temper: "Gentle", shown: "hero", hidden: "gambler", fee: 6,
    want: "To fill Granny Moller’s tin before she counts it.", line: "I only take what they won’t miss. They always miss it." },
  { id: "bess", name: ["Bess", "Harrow"], kin: [["Jem", "brother"], ["Annet", "sister"]], roster: R.HUMAN, trade: "drayman",
    temper: "Brash", shown: "job", hidden: "glory", fee: 7,
    want: "Her own cart and a horse that likes her.", line: "A barrel fell on me Tuesday. I came anyway." },
  { id: "rattle", name: ["Rattle", "Gash"], kin: [["Clank", "brother"], ["Hiss", "sister"]], roster: R.ORC, trade: "ratter",
    temper: "Chatty", shown: "study", hidden: "omens", fee: 5,
    want: "A cat. A big one.", line: "Forty rats a night. I talk to them first. Puts them off." },
  { id: "gill", name: ["Gill", "Sprat"], kin: [["Winkle", "brother"], ["Brine", "cousin"]], roster: R.GOBLIN, trade: "fishmonger",
    temper: "Jittery", shown: "crowd", hidden: "homesick", fee: 4,
    want: "One week in summer at home in Saltmere.", line: "I can hold an eel in a gale. Is the ball worse than that?" },
  { id: "sniv", name: ["Sniv", "Harl"], kin: [["Snell", "brother"], ["Harla", "sister"]], roster: R.SKAVEN, trade: "docker",
    temper: "Proud", shown: "ward", hidden: "price", fee: 7,
    want: "To be called by his name on the quay, not ‘the rat’.", line: "Twelve hours a shift on the quay. A match is a rest." },
  { id: "rowan", name: ["Rowan", "Sedge"], kin: [["Ivy", "sister"], ["Alder", "brother"]], roster: R.ELVEN_UNION, trade: "gravedigger",
    temper: "Gentle", shown: "stitcher", hidden: "omens", fee: 9,
    want: "Fresh flowers on every grave in the Basin yard.", line: "I keep the yard by the Basin. I’d like fewer new arrivals." },
];

export const deckIds = deck.map(card => card.id);

export function cardOf(id: string) {
  return deck.find(card => card.id === id);
}
