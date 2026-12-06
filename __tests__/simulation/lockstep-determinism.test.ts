import { describe, it, expect } from "vitest";
import {
  runMatch,
  createSimGame,
  grantSimInducements,
} from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { stateChecksum } from "../../src/headless/checksum";

const SEEDS = Array.from({ length: 20 }, (_, i) => 1000 + i * 37);

interface Checkpoint {
  step: number;
  type: string;
  a: string;
  b: string;
  pending: boolean;
}

const isDiverged = (checkpoint: Checkpoint) => checkpoint.a !== checkpoint.b;

async function playInLockstep(seed: number) {
  const recording = await runMatch({
    seed,
    rosters: ["Human", "Orc"],
    coaches: [heuristicCoach, heuristicCoach],
  });
  const a = createSimGame(
    seed,
    recording.rosters,
    recording.rerolls,
    recording.lineup
  );
  const b = createSimGame(
    seed,
    recording.rosters,
    recording.rerolls,
    recording.lineup
  );
  await grantSimInducements(a);
  await grantSimInducements(b);
  const checkpoints: Checkpoint[] = [
    { step: -1, type: "setup", a: stateChecksum(a), b: stateChecksum(b), pending: false },
  ];
  for (const [index, step] of recording.steps.entries()) {
    const ra = await a.execute(step.command);
    await b.execute(step.command);
    checkpoints.push({
      step: index,
      type: step.command.type,
      a: stateChecksum(a),
      b: stateChecksum(b),
      pending: Boolean(ra.pendingDecision),
    });
  }
  return { steps: recording.steps.length, checkpoints };
}

describe("lockstep determinism", () => {
  it.each(SEEDS)(
    "seed %i: two engines agree after every command",
    async (seed) => {
      const { steps, checkpoints } = await playInLockstep(seed);
      expect(checkpoints.filter((checkpoint) => isDiverged(checkpoint))).toEqual([]);
      expect(steps).toBeGreaterThan(100);
      expect(checkpoints.filter((checkpoint) => checkpoint.pending).length).toBeGreaterThan(0);
    },
    120_000
  );
});
