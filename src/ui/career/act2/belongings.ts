import type { ActTwo, Goods } from "../../../boundary/careerActTwo";
import { rescues } from "./cup";
import { lastDayShift } from "./ledger";
import { payroll, rostered } from "./rota";

export const goodsNames: Record<Goods, string> = { roof: "The stand roof", treatment: "The treatment table", boots: "The boot chest" };

export function belongings({ ground }: Pick<ActTwo, "ground">): Goods[] {
  return [...(ground?.roof === "done" ? ["roof" as const] : []), ...(ground?.treatment ? ["treatment" as const] : []), "boots"];
}

export function standing(two: Pick<ActTwo, "ground" | "taken">, item: Goods) {
  return belongings(two).includes(item) && !(two.taken ?? []).includes(item);
}

export function returned(two: ActTwo, item: Goods): ActTwo {
  return { ...two, taken: (two.taken ?? []).filter(other => other !== item) };
}

export function vanLoad({ taken = [] }: Pick<ActTwo, "taken">) {
  return ["The shirts", ...taken.map(item => goodsNames[item].toLowerCase())].join(", ");
}

export function loadVan(two: ActTwo, kept: readonly Goods[]): ActTwo {
  const saved = new Set(belongings(two).filter(item => kept.includes(item)).slice(0, rescues(two)));
  return { ...two, taken: belongings(two).filter(item => !saved.has(item)) };
}

export function dayPlaces(two: ActTwo) {
  const saved = belongings(two).length - (two.taken ?? []).length;
  return lastDayShift + Math.max(0, rescues(two) - saved);
}

export function stayers(two: ActTwo) {
  return payroll(two).filter(player => player.out === 0);
}

export function closeShift(two: ActTwo, ids: readonly string[]): ActTwo {
  const onDays = new Set(stayers(two).filter(player => ids.includes(player.id)).slice(0, dayPlaces(two)));
  return rostered(two, player => player.cast !== "ash" && !onDays.has(player));
}
