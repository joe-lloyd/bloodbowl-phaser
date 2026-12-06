import fc from "fast-check";
import { describe, it, expect } from "vitest";
import {
  runMatch,
  createSimGame,
  grantSimInducements,
} from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { stateChecksum } from "../../src/headless/checksum";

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
  it("two engines fed the same commands agree after every command, for any seed", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 2 ** 31 - 1 }), async (seed) => {
        const { steps, checkpoints } = await playInLockstep(seed);
        expect(checkpoints.filter((checkpoint) => isDiverged(checkpoint))).toEqual([]);
        expect(steps).toBeGreaterThan(100);
        expect(checkpoints.filter((checkpoint) => checkpoint.pending).length).toBeGreaterThan(0);
      }),
      { numRuns: 8 }
    );
  }, 300_000);
});
