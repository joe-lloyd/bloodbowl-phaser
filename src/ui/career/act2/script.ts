import type { ActTwo } from "../../../boundary/careerActTwo";
import { calendar, unnamedCalendar } from "./calendar";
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
  if (saved.at === undefined) return named(saved);
  const step = position(saved);
  return step === saved.step ? saved : { ...saved, step };
}

export function nextStep(two: ActTwo) {
  return calendar[position(two)];
}

export function comingFixture(two: ActTwo) {
  const step = calendar.slice(position(two)).find(next => next.kind === "fixture");
  return step?.kind === "fixture" ? step.fixture : undefined;
}

export function stepTitle(two: ActTwo) {
  return "Act II · " + (nextStep(placed(two))?.title ?? "To be continued");
}

export function advance(two: ActTwo): ActTwo {
  return moved(two, position(two) + 1);
}
