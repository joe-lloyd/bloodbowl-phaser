import type { ActTwo } from "../../../boundary/careerActTwo";
import { calendar, unnamedCalendar } from "./calendar";
import { introduced } from "./thalen";
import { signTam } from "./trial";

const stepsAddedWithTrial = 2;

function sinceTrial(saved: ActTwo): ActTwo {
  if (saved.flags.tam || saved.step <= unnamedCalendar.indexOf("trial")) return saved;
  return signTam({ ...saved, step: saved.step + stepsAddedWithTrial });
}

function position({ at, step }: Pick<ActTwo, "at" | "step">) {
  const named = calendar.findIndex(({ id }) => id === at);
  return named === -1 ? step : named;
}

function moved(two: ActTwo, step: number): ActTwo {
  const at = calendar[step]?.id;
  return { ...two, step, ...(at !== undefined && { at }) };
}

function named(saved: ActTwo): ActTwo {
  const two = sinceTrial(saved);
  const earliest = unnamedCalendar.indexOf("fixture:" + String(two.fixtures?.length ?? 0)) + 1;
  const id = unnamedCalendar[Math.max(two.step, earliest)];
  return moved(two, id === undefined ? two.step : position({ at: id, step: two.step }));
}

export function placed(saved: ActTwo): ActTwo {
  const two = introduced(saved);
  if (two.at === undefined) return named(two);
  const step = position(two);
  return step === two.step ? two : { ...two, step };
}

export function nextStep(two: ActTwo) {
  return calendar[position(two)];
}

export function onMatchday(two: ActTwo) {
  const kind = nextStep(two)?.kind;
  return kind === "fixture" || kind === "cup";
}

const sightline = new Set(["fixture", "cup", "ending"]);

export function comingFixture(two: ActTwo) {
  const step = calendar.slice(position(two)).find(next => sightline.has(next.kind) && !next.skip?.(two));
  return step?.kind === "fixture" ? step.fixture : undefined;
}

const numerals = { 2: "II", 3: "III", 4: "IV", 5: "V" };

export function stepTitle(two: ActTwo) {
  if (two.act === 6) return "Season " + String(two.seasons ?? 1) + " · " + (nextStep(placed(two))?.title ?? "Over");
  return "Act " + numerals[two.act ?? 2] + " · " + (nextStep(placed(two))?.title ?? "To be continued");
}

const kept = new Set(["week:1", "week:4", "week:7"]);

export function advance(two: ActTwo): ActTwo {
  let step = position(two) + 1;
  while (calendar[step]?.skip?.(two)) step++;
  const next = moved(two, step);
  if (next.at === undefined || !kept.has(next.at)) return next;
  const { eves, ...eve } = next;
  return { ...next, eves: { ...eves, [next.at]: eve } };
}

export function waysBack({ eves = {} }: ActTwo) {
  return calendar.filter(({ id }) => id in eves).reverse();
}

export function goBack(two: ActTwo, id: string): ActTwo {
  const eve = two.eves?.[id];
  return eve && two.eves ? { ...eve, eves: two.eves } : two;
}

function stepAt(id: string) {
  return calendar.findIndex(step => step.id === id);
}

export function auctionAhead(two: ActTwo) {
  const here = position(two);
  return here > stepAt("basin") && here <= stepAt("lock-day");
}
