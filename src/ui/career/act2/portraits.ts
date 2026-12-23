import type { CastKey } from "./promotions";

export const portraits = { brass: 20, ash: 14, pip: 5, wick: 8, minn: 13, nell: 7, rook: 35, tam: 23, kit: 9 } as const satisfies Partial<Record<CastKey, number>>;
export const [tallow, turvey, ida, venn, walter, ref, alf, hester, lug, dot] = [21, 22, 24, 6, 10, 11, 12, 25, 26, 27];
export const [mercy, len, moss, bess, orra, sid, vennKit] = [28, 29, 30, 31, 32, 33, 34];
