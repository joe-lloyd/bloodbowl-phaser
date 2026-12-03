import { PlayerStatus } from "../../../src/types/Player";
import { type Square } from "./model";

export interface Body {
  team: 1 | 2;
  index: number;
  at: Square;
  status?: PlayerStatus;
  hasBall?: true;
}

export interface Board {
  name: string;
  note: string;
  bomber: Square;
  bodies: Body[];
  aims: Square[];
  trials: number;
}

const around = (centre: Square, reach: number): Square[] => {
  const squares: Square[] = [];
  for (let y = centre.y - reach; y <= centre.y + reach; y++)
    for (let x = centre.x - reach; x <= centre.x + reach; x++) squares.push({ x, y });
  return squares;
};

const enemy = (index: number, x: number, y: number, status?: PlayerStatus): Body => ({
  team: 2,
  index,
  at: { x, y },
  ...(status && { status }),
});

const friend = (index: number, x: number, y: number): Body => ({ team: 1, index, at: { x, y } });

const LANDING_AIMS: Square[] = [
  { x: 5, y: 5 },
  { x: 7, y: 5 },
  { x: 10, y: 5 },
  { x: 14, y: 5 },
  { x: 5, y: 1 },
  { x: 5, y: 0 },
];

export const BOARDS: Board[] = [
  {
    name: "landing",
    note: "No one near the target: the pure landing spread for each range.",
    bomber: { x: 2, y: 5 },
    bodies: [],
    aims: LANDING_AIMS,
    trials: 20_000,
  },
  {
    name: "landing-marked",
    note: "As landing, with one enemy marking the bomber from behind.",
    bomber: { x: 2, y: 5 },
    bodies: [enemy(1, 1, 5)],
    aims: LANDING_AIMS.slice(0, 2),
    trials: 20_000,
  },
  {
    name: "lone-standing",
    note: "One standing AG3+ enemy three squares away.",
    bomber: { x: 5, y: 5 },
    bodies: [enemy(1, 8, 5)],
    aims: around({ x: 8, y: 5 }, 2),
    trials: 3_000,
  },
  {
    name: "lone-prone",
    note: "One prone enemy three squares away: no tackle zone, so no catch.",
    bomber: { x: 5, y: 5 },
    bodies: [enemy(1, 8, 5, PlayerStatus.PRONE)],
    aims: around({ x: 8, y: 5 }, 2),
    trials: 3_000,
  },
  {
    name: "pair-gap",
    note: "Two enemies with an empty square between them.",
    bomber: { x: 5, y: 5 },
    bodies: [enemy(1, 8, 4), enemy(2, 8, 6)],
    aims: around({ x: 8, y: 5 }, 2),
    trials: 3_000,
  },
  {
    name: "scrimmage",
    note: "Three friends facing three enemies, the bomber behind the friends.",
    bomber: { x: 5, y: 5 },
    bodies: [friend(1, 7, 4), friend(2, 7, 5), friend(3, 7, 6), enemy(1, 8, 4), enemy(2, 8, 5), enemy(3, 8, 6)],
    aims: around({ x: 8, y: 5 }, 2),
    trials: 3_000,
  },
  {
    name: "cage",
    note: "An enemy carrier with four team-mates on the corners of his cage.",
    bomber: { x: 8, y: 5 },
    bodies: [
      { ...enemy(1, 12, 5), hasBall: true },
      enemy(2, 11, 4),
      enemy(3, 13, 4),
      enemy(4, 11, 6),
      enemy(5, 13, 6),
    ],
    aims: around({ x: 12, y: 5 }, 2),
    trials: 3_000,
  },
  {
    name: "corridor",
    note: "Two enemies with a gap, and a third standing in the throwing lane.",
    bomber: { x: 5, y: 5 },
    bodies: [enemy(1, 9, 4), enemy(2, 9, 6), enemy(3, 7, 5)],
    aims: around({ x: 9, y: 5 }, 1),
    trials: 3_000,
  },
];
