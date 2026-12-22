import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { entry, recruit } from "../squad";
import { cardOf, trades, type Card } from "./deck";
import { fullSquad } from "./ledger";

type Deck = ActTwo["deck"];
export type Shuffle = (ids: string[]) => string[];
type Origin = Career["origin"];

const smallestBoard = 4;
const shirts = [11, 12, 13, 14, 15, 16, 2, 3, 4, 5, 6, 7, 8];
const raised = "Came back. Doesn’t talk about it.";

export interface Signee {
  card: Card;
  generation: number;
  name: string;
  tie?: string;
}

export interface CardView extends Signee {
  revealed: boolean;
}

function draw(deck: Deck) {
  const [top, ...order] = deck.order;
  return { top, deck: { ...deck, order } };
}

function deal(deck: Deck, squad: number): Deck {
  const size = Math.max(smallestBoard, fullSquad - squad);
  let next = deck;
  while (next.board.length < size) {
    const { top, deck: rest } = draw(next);
    if (top === undefined) break;
    next = { ...rest, board: [...rest.board, top] };
  }
  return next;
}

export function redeal(two: ActTwo, shuffle: Shuffle): ActTwo {
  const { order, board, gone } = two.deck;
  const kin = { ...two.deck.kin };
  for (const id of gone) kin[id] = (kin[id] ?? 0) + 1;
  return { ...two, deck: deal({ ...two.deck, order: [...order, ...board, ...shuffle(gone)], board: [], gone: [], kin }, two.club.length) };
}

function generationName({ name, kin }: Card, generation: number) {
  if (generation === 0) return name.join(" ");
  return entry(kin, (generation - 1) % kin.length)[0] + " " + name[1];
}

const vouchedBy = { ash: "Ash", minn: "Minn", nell: "Nell" } as const;

function vouched(card: Card, deck: Deck, signed: Signee): Signee {
  const by = deck.vouch?.card === card.id ? deck.vouch.by : undefined;
  return by === undefined || signed.tie !== undefined ? signed : { ...signed, tie: "Vouched for by " + vouchedBy[by] + "." };
}

function signee(card: Card, deck: Deck, origin: Origin): Signee {
  return vouched(card, deck, lineage(card, deck, origin));
}

function lineage(card: Card, deck: Deck, origin: Origin): Signee {
  const generation = deck.kin[card.id] ?? 0;
  if (generation === 0) return { card, generation, name: generationName(card, 0) };
  if (origin === "Necromancer") return { card, generation, name: generationName(card, 0), tie: raised };
  const [, relation] = entry(card.kin, (generation - 1) % card.kin.length);
  const tie = generationName(card, generation - 1) + "’s " + relation + ".";
  return { card, generation, name: generationName(card, generation), tie };
}

function enlist({ card, generation, name, tie }: Signee, { number, revealed }: Pick<ClubPlayer, "number" | "revealed">): ClubPlayer {
  const player: ClubPlayer = {
    id: generation === 0 ? "recruit:" + card.id : ["kin", card.id, generation].join(":"),
    name, number, roster: card.roster, position: recruit(card.roster).positionName, recruit: card.id,
    spp: 0, advancements: 0, skills: [trades[card.trade][1]], promoted: false, out: 0, revealed: revealed ?? false,
  };
  return tie === undefined ? player : { ...player, tie };
}

function freeShirt(two: Pick<ActTwo, "club">) {
  const worn = new Set(two.club.map(p => p.number));
  return shirts.find(n => !worn.has(n));
}

function seen(deck: Deck) {
  return deck.seen ?? [];
}

export function boardCards(two: ActTwo, origin: Origin): CardView[] {
  const known = seen(two.deck);
  const cards = two.deck.board.map(id => cardOf(id)).filter(card => card !== undefined);
  return cards.map(card => ({ ...signee(card, two.deck, origin), revealed: known.includes(card.id) }));
}

export function memberCard(player: ClubPlayer): CardView | undefined {
  const card = cardOf(player.recruit ?? "");
  if (!card) return undefined;
  const view = { card, generation: 0, name: player.name, revealed: player.revealed ?? false };
  return player.tie === undefined ? view : { ...view, tie: player.tie };
}

export function canSign(two: ActTwo, card: Card) {
  return two.deck.board.includes(card.id) && two.crowns >= card.fee && freeShirt(two) !== undefined;
}

export function sign(two: ActTwo, id: string, origin: Origin): ActTwo {
  const card = cardOf(id);
  const number = freeShirt(two);
  if (!card || number === undefined || !canSign(two, card)) return two;
  const recruited = enlist(signee(card, two.deck, origin), { number, revealed: seen(two.deck).includes(id) });
  return {
    ...two,
    crowns: two.crowns - card.fee,
    club: [...two.club, recruited],
    deck: withoutVouch({ ...two.deck, board: two.deck.board.filter(c => c !== id), seen: seen(two.deck).filter(c => c !== id) }, id),
  };
}

function withoutVouch(deck: Deck, id: string): Deck {
  if (deck.vouch?.card !== id) return deck;
  const { vouch: _spent, ...rest } = deck;
  return rest;
}

export function release(two: ActTwo, id: string): ActTwo {
  const player = two.club.find(member => member.id === id);
  if (!player?.recruit || player.cast) return two;
  return {
    ...two,
    club: two.club.filter(member => member !== player),
    lost: [...two.lost, { name: player.name, number: player.number, cause: "left", fixture: two.fixtures?.length ?? 0 }],
    deck: { ...two.deck, gone: [...two.deck.gone, player.recruit] },
  };
}

export function reveal(two: ActTwo, id: string): ActTwo {
  const known = seen(two.deck);
  return known.includes(id) ? two : { ...two, deck: { ...two.deck, seen: [...known, id] } };
}

export function candidate(two: ActTwo, id: string, origin: Origin) {
  const card = cardOf(id);
  return card && enlist(signee(card, two.deck, origin), { number: freeShirt(two) ?? 16 });
}

export function fillShirts(two: ActTwo, origin: Origin): ActTwo {
  let next = two;
  const heirs = two.lost.filter(l => l.fixture === 0);
  for (const { name, number } of heirs) {
    const { top, deck } = draw(next.deck);
    const card = cardOf(top ?? "");
    if (!card) break;
    const heir = { ...signee(card, deck, origin), tie: "Took " + name + "’s shirt." };
    next = { ...next, deck, club: [...next.club, enlist(heir, { number })] };
  }
  return { ...next, deck: deal(next.deck, next.club.length) };
}

export function recruitLook(player: Pick<ClubPlayer, "roster" | "position" | "recruit">) {
  if (player.recruit === undefined) return;
  return appearanceOf({ id: "recruit:" + player.recruit, positionName: player.position }, player.roster);
}
