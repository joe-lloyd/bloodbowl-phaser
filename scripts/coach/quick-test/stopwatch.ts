import type { Coach } from "../../../src/simulation/coach";

type Side = "changed" | "against";

export function createStopwatch() {
  const ms = { changed: 0, against: 0 };
  return {
    timed: (side: Side, coach: Coach): Coach => ({
      ...coach,
      async choose(context) {
        const started = performance.now();
        const choice = await coach.choose(context);
        ms[side] += performance.now() - started;
        return choice;
      },
    }),
    read() {
      const seconds = { changed: ms.changed / 1000, against: ms.against / 1000 };
      ms.changed = 0;
      ms.against = 0;
      return seconds;
    },
  };
}
