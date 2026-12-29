const LISTED_TRIES = 8;

const SURPRISE_TRIES = 4;

const STAGES = [
  { keep: 12, tries: 12 },
  { keep: 4, tries: 28 },
] as const;

interface Tries {
  from: number;
  to: number;
}

export type TryPlays<T> = (
  options: readonly T[],
  tries: Tries
) => Promise<readonly (readonly number[])[]>;

interface Trial<T> {
  option: T;
  scores: number[];
}

interface SurpriseSearch<T> {
  listed: readonly [T, ...T[]];
  surprises: readonly T[];
  play: TryPlays<T>;
}

const unplayed = <T>(option: T): Trial<T> => ({ option, scores: [] });

function meanOver<T extends { cost?: number }>(
  { option, scores }: Trial<T>,
  tries: number
): number {
  let total = 0;
  for (const score of scores.slice(0, tries)) total += score;
  return total / tries - (option.cost ?? 0);
}

async function playTo<T>(
  trials: readonly Trial<T>[],
  tries: number,
  play: TryPlays<T>
): Promise<boolean> {
  for (const from of new Set(trials.map(({ scores }) => scores.length))) {
    if (from >= tries) continue;
    const group = trials.filter(({ scores }) => scores.length === from);
    const rows = await play(
      group.map(({ option }) => option),
      { from, to: tries }
    );
    for (const row of rows)
      for (const [column, { scores }] of group.entries()) {
        const score = row[column];
        if (score === undefined)
          throw new RangeError("Playout result omitted an option score");
        scores.push(score);
      }
    if (rows.length < tries - from) return false;
  }
  return true;
}

function leaderOf<T extends { cost?: number }>(
  trials: readonly Trial<T>[],
  favourite: Trial<T>
): Trial<T> {
  const tries = Math.min(...trials.map(({ scores }) => scores.length));
  if (tries === 0) return favourite;
  let leader = favourite;
  for (const trial of trials)
    if (meanOver(trial, tries) > meanOver(leader, tries)) leader = trial;
  return leader;
}

function bestTrials<T extends { cost?: number }>(
  trials: readonly Trial<T>[],
  tries: number,
  keep: number
): Trial<T>[] {
  return [...trials]
    .sort((a, b) => meanOver(b, tries) - meanOver(a, tries))
    .slice(0, keep);
}

export async function searchWithSurprises<T extends { cost?: number }>({
  listed: [first, ...others],
  surprises,
  play,
}: SurpriseSearch<T>): Promise<T> {
  const planned = unplayed(first);
  const listed = [planned, ...others.map((option) => unplayed(option))];
  const extra = surprises.map((option) => unplayed(option));
  const listedInTime = await playTo(listed, LISTED_TRIES, play);
  let favourite = leaderOf(listed, planned);
  if (!listedInTime || !(await playTo(extra, SURPRISE_TRIES, play)))
    return favourite.option;
  let left = [...listed, ...extra];
  let played = SURPRISE_TRIES;
  for (const { keep, tries } of STAGES) {
    left = [...new Set([...bestTrials(left, played, keep), favourite])];
    if (!(await playTo(left, tries, play))) return favourite.option;
    favourite = leaderOf(left, favourite);
    played = tries;
  }
  return favourite.option;
}
