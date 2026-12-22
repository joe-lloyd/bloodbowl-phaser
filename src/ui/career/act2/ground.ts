import type { ActTwo, Goods } from "../../../boundary/careerActTwo";
import { belongings, goodsNames, returned, standing } from "./belongings";
import { building, collection } from "./ledger";
import { line } from "./quirks";

const upgrades = ["towpath", "roof", "treatment"] as const;
type Upgrade = (typeof upgrades)[number];
export type Job = Upgrade | `fetch-${Goods}` | `send-${Goods}`;

export interface Work {
  id: Job;
  label: string;
  crowns: number;
  days: number;
  done: (two: ActTwo) => ActTwo;
}

function firstChoice({ annals, ground }: ActTwo) {
  const final = annals?.two.fixtures.at(-1);
  return final !== undefined && final.us > final.them && ground?.roof !== "done" && !ground?.treatment;
}

function receipts(two: ActTwo): Work[] {
  return (two.taken ?? []).flatMap(item => {
    const done = (now: ActTwo) => returned(now, item);
    return [
      { id: `fetch-${item}` as const, label: "Fetch " + goodsNames[item].toLowerCase(), crowns: 0, days: 1, done },
      { id: `send-${item}` as const, label: "Have " + goodsNames[item].toLowerCase() + " sent round", crowns: collection.crowns, days: 0, done },
    ];
  });
}

function upgrade(job: Upgrade) {
  return ({ ground = { towpath: 0 }, ...two }: ActTwo): ActTwo => {
    if (job === "towpath") return { ...two, ground: { ...ground, towpath: ground.towpath + 1 } };
    return { ...two, ground: job === "roof" ? { ...ground, roof: "done" } : { ...ground, treatment: true } };
  };
}

function improvements(two: ActTwo, ground: NonNullable<ActTwo["ground"]>): Work[] {
  const price = (crowns: number) => firstChoice(two) ? crowns / 2 : crowns;
  const left = building.towpathDays - ground.towpath;
  const owned = belongings(two);
  return [
    ...(left > 0 ? [{ id: "towpath" as const, label: "Towpath · " + String(ground.towpath) + " of " + String(building.towpathDays) + " days", crowns: 0, days: 1, done: upgrade("towpath") }] : []),
    ...(owned.includes("roof") ? [] : [{ id: "roof" as const, label: "Stand roof", crowns: price(building.roof), days: ground.roof === "begun" ? 0 : 1, done: upgrade("roof") }]),
    ...(owned.includes("treatment") ? [] : [{ id: "treatment" as const, label: "Treatment room", crowns: price(building.treatment), days: 1, done: upgrade("treatment") }]),
  ];
}

export function works(two: ActTwo): Work[] {
  if (!two.ground || two.act === 4) return [];
  return [...receipts(two), ...improvements(two, two.ground)];
}

export function roofed(two: ActTwo) {
  return standing(two, "roof");
}

export function invoice({ label, crowns }: Work) {
  return line(label, { crowns: -crowns });
}
