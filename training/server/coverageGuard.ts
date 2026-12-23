import type {
  BlockUse,
  PolicyUse,
  VarietyFile,
} from "../../scripts/coach/training-loop/varietyFile";
import { createCoachRng } from "../../src/simulation/rng";
import type { GuardRow, VarietyCheck } from "../boundary/schemas";
import { blockInterval } from "./labResult";

const SAMPLE = 100;
const SHUFFLES = 2000;
const FALSE_ALARMS = 0.025;
const AVERAGE_TEAM = "The average team";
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

function richness(
  matches: number,
  uses: Iterable<number>,
  size: number
): number {
  let total = 0;
  for (const used of uses) total += 1 - missChance(matches, used, size);
  return total;
}

const KINDS = ["actions", "skills"] as const;
type Kind = (typeof KINDS)[number];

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

interface Track {
  roster: string;
  kind: Kind;
  pairs: readonly string[];
  tallies: readonly Tally[];
}

const NOTHING = { candidate: 0, current: 0 };

const changeOf = ({ candidate, current } = NOTHING) => candidate - current;

const swapSides = (tally: Tally): Tally => ({
  candidate: tally.frozen,
  frozen: tally.candidate,
  candidates: tally.frozens,
  frozens: tally.candidates,
});

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

function changesWith(
  tracks: readonly Track[],
  swapped: ReadonlySet<string>
): number[] {
  const changes = tracks.map(({ pairs, tallies }) => {
    const sides = tallies.map((tally, i) =>
      swapped.has(pairs[i] ?? "") ? swapSides(tally) : tally
    );
    return changeOf(variety(sides) ?? NOTHING);
  });
  const averages = KINDS.map((kind) =>
    mean(changes.filter((_, i) => tracks[i]?.kind === kind))
  );
  return [...changes, ...averages];
}

function flagsOf(tracks: readonly Track[]): boolean[] {
  const pairs = [...new Set(tracks.flatMap((track) => track.pairs))];
  const rng = createCoachRng(714);
  const shuffles = Array.from({ length: SHUFFLES }, () =>
    changesWith(tracks, new Set(pairs.filter(() => rng.next() < 0.5)))
  );
  const found = changesWith(tracks, new Set());
  const spreads = found.map((_, i) =>
    Math.sqrt(mean(shuffles.map((changes) => (changes[i] ?? 0) ** 2)))
  );
  const scored = (changes: readonly number[]) =>
    changes.map((change, i) => {
      const spread = spreads[i] ?? 0;
      return spread > 0 ? change / spread : 0;
    });
  const lowest = shuffles.map((changes) => Math.min(...scored(changes)));
  return scored(found).map((score) => {
    const asLow = lowest.filter((low) => low <= score).length;
    return (asLow + 1) / (SHUFFLES + 1) < FALSE_ALARMS;
  });
}

function checkOf({ tallies }: Track, fewer: boolean): VarietyCheck {
  const interval = blockInterval(tallies, (sample) => {
    const drawn = variety(sample);
    return drawn && changeOf(drawn);
  });
  return { ...(variety(tallies) ?? NOTHING), interval, fewer };
}

function averageOf(checks: readonly VarietyCheck[], fewer: boolean): VarietyCheck {
  return {
    candidate: mean(checks.map((check) => check.candidate)),
    current: mean(checks.map((check) => check.current)),
    interval: null,
    fewer,
  };
}

export function guardRows(file: VarietyFile): GuardRow[] {
  const rosters = Object.entries(file.rosters).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const tracksFor = (kind: Kind): Track[] =>
    rosters.map(([roster, blocks]) => ({
      roster,
      kind,
      pairs: blocks.map(({ block }) => block),
      tallies: talliesOf(blocks, kind),
    }));
  const actionTracks = tracksFor("actions");
  const skillTracks = tracksFor("skills");
  const flags = flagsOf([...actionTracks, ...skillTracks]);
  const checked = (tracks: readonly Track[], from: number) =>
    tracks.map((track, i) => checkOf(track, flags[from + i] ?? false));
  const actions = checked(actionTracks, 0);
  const skills = checked(skillTracks, rosters.length);
  const [fewerActions = false, fewerSkills = false] = flags.slice(-2);
  const average: GuardRow = {
    roster: AVERAGE_TEAM,
    actions: averageOf(actions, fewerActions),
    skills: averageOf(skills, fewerSkills),
  };
  const teams = rosters.flatMap(([roster], i) => {
    const [own, learned] = [actions[i], skills[i]];
    return own && learned ? { roster, actions: own, skills: learned } : [];
  });
  return [average, ...teams];
}

export const narrower = ({ actions, skills }: GuardRow): Kind | null => {
  if (actions.fewer) return "actions";
  return skills.fewer ? "skills" : null;
};
