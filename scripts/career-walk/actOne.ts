import type { Career } from "../../src/boundary/career";
import { fallen } from "../../src/boundary/careerBook";
import { debrief } from "../../src/ui/career/debriefs";
import { directed } from "../../src/ui/career/direction";
import { prepareDrive, prepareOuting } from "../../src/ui/career/drives";
import { encounter, supper } from "../../src/ui/career/encounters";
import { fatal, matchShirts, recruitment, rewind, spend, type Stop, unavailable, type Week, weekOf } from "../../src/ui/career/week";
import { actOneOver } from "../../src/ui/career/act2/carryOver";
import type { Walk } from "./walk";

const route: readonly Stop[] = ["Crown", "Recruit", "Pip", "Wick", "Nell", "Brass", "Treatment", "Training"];
const stepLimit = 400;
const lastCrownDrive = 6;

function weekLost({ results }: Career, { fit, spare, day }: Week) {
  if (results.length === lastCrownDrive) return fit.length === 0;
  return spare < 0 || (day === 6 && fit.length < 7);
}

function nextStop(week: Week) {
  const open = route.filter(stop => unavailable(week, stop) === "");
  const saturday = week.day === 5 && week.injured.size > 0 && open.includes("Treatment");
  const stop = saturday ? "Treatment" : open[0];
  if (!stop) throw new Error("nowhere to go on day " + String(week.day));
  return stop;
}

async function visit(walk: Walk, stop: Stop) {
  const { run } = walk;
  walk.read(encounter(run, stop));
  const next = spend(run, stop);
  if (stop !== "Crown" && !recruitment(stop)) {
    walk.save(next);
    return;
  }
  const last = run.results.length === lastCrownDrive;
  const shirts = matchShirts(weekOf(run), stop);
  const carrier = last ? Math.floor(walk.random() * shirts.length) : 0;
  const result = await walk.drive(prepareOuting(run, stop, carrier));
  walk.save({ ...next, results: [...run.results, result] });
  walk.log.push("Act I · " + stop + " · " + result.side);
}

async function wardDay(walk: Walk) {
  const { run } = walk;
  if (run.week?.honest === undefined) {
    walk.save({ ...run, week: { days: [], honest: walk.read(supper(run)) === 1 } });
    return;
  }
  const scene = debrief(run);
  if (scene) walk.read(scene);
  const week = weekOf(run);
  if (!weekLost(run, week)) return visit(walk, nextStop(week));
  walk.tally.retries += 1;
  walk.log.push("Act I · the week starts again");
  walk.save({ ...run, results: run.results.slice(0, 1), week: { days: [] } });
}

async function roadDrive(walk: Walk) {
  const { run } = walk;
  const scene = directed(run, null);
  walk.read(scene);
  const answer = Math.floor(walk.random() * scene.answers.length);
  const result = await walk.drive(prepareDrive(run, answer));
  const next = { ...run, results: [...run.results, result] };
  if (fallen(next)) {
    walk.tally.retries += 1;
    return;
  }
  walk.save(next);
  walk.log.push("Act I · " + scene.title + " · " + result.side);
}

async function step(walk: Walk) {
  const { run } = walk;
  if (fatal(run)) {
    walk.tally.retries += 1;
    walk.save(rewind(run));
    return;
  }
  const inWard = run.results.length > 0 && run.results.length < 7;
  await (inWard ? wardDay(walk) : roadDrive(walk));
}

export async function playActOne(walk: Walk) {
  for (let count = 0; !actOneOver(walk.run); count++) {
    if (count > stepLimit) throw new Error("Act I never ends");
    await step(walk);
  }
}
