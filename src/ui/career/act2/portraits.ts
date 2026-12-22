import type { CastKey } from "./promotions";

export const portraits = { brass: 20, ash: 14, pip: 5, wick: 8, minn: 13, nell: 7, tam: 23, kit: 9 } as const satisfies Partial<Record<CastKey, number>>;
export const [tallow, ref, alf] = [21, 11, 12];
