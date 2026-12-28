const FIRST_LOOK = 20;
const LOOK_EVERY = 5;
const CLEAR_AT_ANY_LOOK = 2.24;

function isClear(gains: readonly number[], planned: number): boolean {
  const played = gains.length;
  if (played < FIRST_LOOK || played >= planned || played % LOOK_EVERY !== 0) return false;
  const lead = gains.reduce((sum, gain) => sum + gain, 0);
  const squares = gains.reduce((sum, gain) => sum + (gain - lead / played) ** 2, 0);
  const spreadOfAll = Math.sqrt((squares / (played - 1)) * planned);
  return Math.abs(lead) > CLEAR_AT_ANY_LOOK * spreadOfAll;
}

interface LeadWatch {
  record: (unit: number, gain: number | null) => boolean;
  counted: () => number;
}

export function watchLead(planned: number): LeadWatch {
  const waiting = new Map<number, number | null>();
  const gains: number[] = [];
  let next = 0;
  let clear = false;
  return {
    record(unit, gain) {
      waiting.set(unit, gain);
      while (!clear && waiting.has(next)) {
        const due = waiting.get(next) ?? null;
        next++;
        if (due === null) continue;
        gains.push(due);
        clear = isClear(gains, planned);
      }
      return clear;
    },
    counted: () => (clear ? next : planned),
  };
}
