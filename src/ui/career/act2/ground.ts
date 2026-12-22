import type { ActTwo } from "../../../boundary/careerActTwo";
import { building } from "./ledger";
import { line } from "./quirks";

export type Job = "towpath" | "roof" | "treatment";

export interface Work {
  id: Job;
  label: string;
  crowns: number;
  days: number;
}

function firstChoice({ annals, ground }: ActTwo) {
  const final = annals?.two.fixtures.at(-1);
  return final !== undefined && final.us > final.them && ground?.roof !== "done" && !ground?.treatment;
}

export function works(two: ActTwo): Work[] {
  const { ground } = two;
  if (!ground || two.act === 4) return [];
  const price = (crowns: number) => firstChoice(two) ? crowns / 2 : crowns;
  const left = building.towpathDays - ground.towpath;
  return [
    ...(left > 0 ? [{ id: "towpath" as const, label: "Towpath · " + String(ground.towpath) + " of " + String(building.towpathDays) + " days", crowns: 0, days: 1 }] : []),
    ...(ground.roof === "done" ? [] : [{ id: "roof" as const, label: "Stand roof", crowns: price(building.roof), days: ground.roof === "begun" ? 0 : 1 }]),
    ...(ground.treatment ? [] : [{ id: "treatment" as const, label: "Treatment room", crowns: price(building.treatment), days: 1 }]),
  ];
}

export function built(ground: NonNullable<ActTwo["ground"]>, job: Job): NonNullable<ActTwo["ground"]> {
  if (job === "towpath") return { ...ground, towpath: ground.towpath + 1 };
  return job === "roof" ? { ...ground, roof: "done" } : { ...ground, treatment: true };
}

export function invoice({ label, crowns }: Work) {
  return line(label, { crowns: -crowns });
}
