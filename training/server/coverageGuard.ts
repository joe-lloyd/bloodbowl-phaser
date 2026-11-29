import type {
  BlockUse,
  PolicyUse,
  VarietyFile,
} from "../../scripts/coach/training-loop/varietyFile";
import type { GuardRow, VarietyCheck } from "../boundary/schemas";
import { blockInterval } from "./labResult";

const SAMPLE = 100;
const logFactorials = [0];

function logFactorial(n: number): number {
  for (let k = logFactorials.length; k <= n; k++)
    logFactorials.push((logFactorials[k - 1] ?? 0) + Math.log(k));
  return logFactorials[n] ?? 0;
}

function missChance(matches: number, used: number, size: number): number {
  if (matches - used < size) return 0;
  return Math.exp(
    logFactorial(matches - used) -
      logFactorial(matches - used - size) -
      logFactorial(matches) +
      logFactorial(matches - size)
  );
}

export function richness(
  matches: number,
  uses: Iterable<number>,
  size: number
): number {
  let total = 0;
  for (const used of uses) total += 1 - missChance(matches, used, size);
  return total;
}

type Kind = "actions" | "skills";

interface Tally {
  candidate: number[];
  frozen: number[];
  candidates: number;
  frozens: number;
}

function talliesOf(blocks: readonly BlockUse[], kind: Kind): Tally[] {
  const names = [
    ...new Set(
      blocks.flatMap((b) => [
        ...Object.keys(b.candidate[kind]),
        ...Object.keys(b.frozen[kind]),
      ])
    ),
  ];
  const countsOf = (use: PolicyUse) =>
    names.map((name) => use[kind][name] ?? 0);
  return blocks.map((b) => ({
    candidate: countsOf(b.candidate),
    frozen: countsOf(b.frozen),
    candidates: b.candidate.matches,
    frozens: b.frozen.matches,
  }));
}

function summed(tallies: readonly Tally[]): Tally {
  const width = tallies[0]?.candidate.length ?? 0;
  const total: Tally = {
    candidate: Array.from({ length: width }, () => 0),
    frozen: Array.from({ length: width }, () => 0),
    candidates: 0,
    frozens: 0,
  };
  for (const tally of tallies) {
    total.candidates += tally.candidates;
    total.frozens += tally.frozens;
    for (let i = 0; i < width; i++) {
      total.candidate[i] =
        (total.candidate[i] ?? 0) + (tally.candidate[i] ?? 0);
      total.frozen[i] = (total.frozen[i] ?? 0) + (tally.frozen[i] ?? 0);
    }
  }
  return total;
}

function variety(tallies: readonly Tally[]) {
  const total = summed(tallies);
  const size = Math.min(SAMPLE, total.candidates, total.frozens);
  if (size === 0) return null;
  return {
    candidate: richness(total.candidates, total.candidate, size),
    current: richness(total.frozens, total.frozen, size),
  };
}

function check(blocks: readonly BlockUse[], kind: Kind): VarietyCheck {
  const tallies = talliesOf(blocks, kind);
  const whole = variety(tallies) ?? { candidate: 0, current: 0 };
  const interval = blockInterval(tallies, (sample) => {
    const drawn = variety(sample);
    return drawn && drawn.candidate - drawn.current;
  });
  return { ...whole, interval };
}

export const guardRows = (file: VarietyFile): GuardRow[] =>
  Object.entries(file.rosters)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([roster, blocks]) => ({
      roster,
      actions: check(blocks, "actions"),
      skills: check(blocks, "skills"),
    }));

export const narrower = ({ actions, skills }: GuardRow): Kind | null => {
  if (actions.interval && actions.interval.high < 0) return "actions";
  return skills.interval && skills.interval.high < 0 ? "skills" : null;
};
