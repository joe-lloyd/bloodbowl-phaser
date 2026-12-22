import type { ActTwo, Goods } from "../../../boundary/careerActTwo";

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

export function stillOut({ taken = [] }: Pick<ActTwo, "taken">) {
  const list = taken.map((item, i) => i === 0 ? goodsNames[item] : goodsNames[item].toLowerCase()).join(", ");
  return "Still out · " + list + (taken.includes("boots") ? ". No training without boots." : "");
}
