import { outings, type Career, type Outing, type Result } from "../../boundary/career";

export type Stop = Outing | "Crown";
export const stops: readonly Stop[] = [...outings, "Crown"];
export const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "Next Monday", "Next Tuesday"];
export const venues: Record<Stop, string> = {
  Pip: "Bent Penny", Wick: "Sluice gates", Nell: "Fish market", Brass: "Trial ground",
  Training: "Nell’s yard", Treatment: "Infirmary", Recruit: "East docks", Crown: "Crown Stadium",
};

const numbers: Partial<Record<Stop, number>> = { Pip: 4, Wick: 5, Nell: 7, Brass: 2 };
export function recruitment(stop: Stop) {
  return numbers[stop] !== undefined;
}
const founders = [1, 3, 6];
const names = ["", "You", "Brass", "Ash", "Pip", "Wick", "Minn", "Nell"];
export const faces = [0, 0, 12, 14, 5, 8, 13, 7];

export function lostRecruit(run: Career, shirt: number) {
  return run.week !== undefined && run.results.slice(1, 7).some(r => r.dead.some(d => d.number === shirt));
}

export function fatal(run: Career) {
  if (!run.week || run.results.length > 7) return;
  const shirts = run.results.length === 1 ? [1] : founders;
  return run.results.at(-1)?.dead.find(d => shirts.includes(d.number));
}

function attendance(run: Career) {
  const injured = new Map<number, number>();
  const missing = new Set<number>();
  const locals = new Set<number>();
  const signed = [...founders];
  if (run.results[0]?.hurt.includes(1)) injured.set(1, 2);
  function settle(result: Result, day: number) {
    for (const n of result.hurt) injured.set(n, day + 3);
    for (const loss of result.dead) {
      missing.add(loss.number);
      injured.delete(loss.number);
    }
  }
  function fill() {
    const n = [...missing][0];
    if (n === undefined) return;
    missing.delete(n);
    locals.add(n);
  }
  return { injured, missing, locals, signed, settle, fill };
}

function logbook(run: Career) {
  const calendar = run.week?.days ?? [];
  const book = attendance(run);
  const { injured, signed } = book;
  let index = 1;
  let drills = 0;
  for (const [i, stop] of calendar.entries()) {
    const shirt = numbers[stop];
    if (shirt) {
      signed.push(shirt);
      const played = run.results[index++];
      if (played) book.settle(played, i);
    } else if (stop === "Training") drills++;
    else if (stop === "Recruit") book.fill();
    else if (stop === "Treatment") injured.clear();
  }
  const first = run.results[5];
  if (first) book.settle(first, 6);
  return { ...book, calendar, drills };
}

export function weekOf(run: Career) {
  const { calendar, injured, missing, locals, signed, drills } = logbook(run);
  const day = calendar.length;
  for (const [n, until] of injured) if (until <= day) injured.delete(n);
  const fit = signed.filter(n => !injured.has(n) && !missing.has(n));
  const needed = 7 - signed.length + missing.size;
  const spare = 6 - day - needed;
  return { calendar, day, drills, injured, missing, locals, signed, fit, needed, spare };
}

export type Week = ReturnType<typeof weekOf>;

export function unavailable(w: Week, stop: Stop) {
  const { day } = w;
  if (stop === "Crown") return day < 6 ? "Sunday · Bring seven fit players." : "";
  if (day >= 6) return "Registration has closed.";
  return daytime(w, stop);
}

function daytime(w: Week, stop: Exclude<Stop, "Crown">) {
  const { missing, drills, injured } = w;
  if (stop === "Recruit") return missing.size > 0 ? "" : "No vacant shirts.";
  if (stop === "Training") return drills < 2 ? "" : "Both plays rehearsed.";
  if (stop === "Treatment") return injured.size > 0 ? "" : "Everyone is fit.";
  return guestLock(w, stop);
}

function guestLock(w: Week, stop: Exclude<Stop, "Crown">) {
  const { calendar, fit } = w;
  if (calendar.includes(stop)) return "Already signed.";
  if (stop === "Nell" && w.signed.length < 5) return "Sign Pip and Wick first.";
  if (stop === "Brass" && !calendar.includes("Nell")) return "Nell has the gate key.";
  return fit.length > 0 ? "" : "Treat your injured players first.";
}

export function spend(run: Career, stop: Stop) {
  if (!run.week || stop === "Crown") return run;
  const calendar = [...run.week.days, stop];
  return { ...run, week: { ...run.week, days: calendar } };
}

export function rewind(run: Career): Career {
  const week = run.week;
  if (!week || run.results.length > 5 || week.days.length === 0) return { ...run, results: run.results.slice(0, -1) };
  const last = week.days.at(-1);
  const results = last && numbers[last] ? run.results.slice(0, -1) : run.results;
  return { ...run, results, week: { ...week, days: week.days.slice(0, -1) } };
}

export function matchShirts(w: Week, stop: Stop) {
  const guest = numbers[stop];
  return guest ? [...w.fit, guest] : w.fit;
}

export function playerLabel(w: Week, n: number) {
  return w.locals.has(n) ? "Local " + String(n) : names[n];
}
