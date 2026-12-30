import type { SimulationSeat } from "../../../src/boundary/nativeSimulator";
import { simulationCoach } from "../../../src/simulation/commands/shared";
import type { Coach } from "../../../src/simulation/coach";

type Side = "changed" | "against";

export function createStopwatch() {
  const ms = { changed: 0, against: 0 };
  return {
    timed(side: Side, coach: Coach, settings?: SimulationSeat): Coach {
      const measured: Coach = {
        ...coach,
        async choose(context) {
          const started = performance.now();
          const choice = await coach.choose(context);
          ms[side] += performance.now() - started;
          return choice;
        },
      };
      if (!settings) return measured;
      return simulationCoach(measured, {
        ...settings,
        onThinking(elapsed) {
          ms[side] += elapsed;
        },
      });
    },
    read() {
      const seconds = { changed: ms.changed / 1000, against: ms.against / 1000 };
      ms.changed = 0;
      ms.against = 0;
      return seconds;
    },
  };
}
