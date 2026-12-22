import { z } from "zod";
import { parseJson } from "../../src/boundary/json";

const prefix = "career-result ";

const outcomeSchema = z.object({
  seed: z.number(),
  hero: z.string(),
  crew: z.string(),
  stoppedAt: z.string(),
  broke: z.string(),
  log: z.array(z.string()),
  tally: z.object({ matches: z.number(), drives: z.number(), scenes: z.number(), reloads: z.number(), retries: z.number() }),
});

export type Outcome = z.infer<typeof outcomeSchema>;

export function encodeOutcome(outcome: Outcome) {
  return prefix + JSON.stringify(outcome);
}

export function readOutcome(output: string) {
  const line = output.split("\n").findLast(text => text.startsWith(prefix));
  return line === undefined ? undefined : parseJson(line.slice(prefix.length), outcomeSchema);
}

function middle(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function crownsByAct(outcomes: readonly Outcome[]) {
  const acts = new Map<string, number[]>();
  for (const { log } of outcomes) {
    let seasons = 0;
    for (const line of log) {
      const found = /^— (?<title>.+?) · (?<crowns>\d+) crowns/.exec(line)?.groups;
      if (!found) continue;
      const { title = "", crowns = "0" } = found;
      const act = title === "Season over" ? "Season " + String(++seasons) : title;
      acts.set(act, [...(acts.get(act) ?? []), Number(crowns)]);
    }
  }
  return acts;
}

export function summarise(outcomes: readonly Outcome[]) {
  const sum = (key: keyof Outcome["tally"]) => String(outcomes.reduce((total, { tally }) => total + tally[key], 0));
  const broken = outcomes.filter(({ broke }) => broke !== "");
  return [
    String(outcomes.length - broken.length) + " of " + String(outcomes.length) + " careers reached the end.",
    [sum("matches") + " matches", sum("drives") + " drives", sum("scenes") + " scenes", sum("reloads") + " saves read back", sum("retries") + " retries"].join(" · "),
    "",
    "Crowns at the end of each act: lowest, middle, highest",
    ...[...crownsByAct(outcomes)].map(([act, crowns]) => "  " + act.padEnd(16) + [Math.min(...crowns), middle(crowns), Math.max(...crowns)].map(n => String(n).padStart(6)).join("")),
    ...broken.map(({ seed, hero, crew, stoppedAt, broke }) => "\nCareer " + String(seed) + " (" + hero + ", " + crew + ") stopped at " + stoppedAt + "\n  " + broke),
  ].join("\n");
}
