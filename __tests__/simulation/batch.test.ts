import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { runBatch } from "../../src/simulation/commands/run";
import { parseRecording, replayRecording } from "../../src/simulation/replay";
import { RosterName } from "../../src/types/Team";

const summary = z.object({
  perMatch: z.array(z.object({ seed: z.number(), file: z.string(), hash: z.string() })),
  findings: z.array(z.object({ kind: z.string(), count: z.number() })),
  commandCoverage: z.record(z.string(), z.number()),
});

it("keeps both Gutter Bowl venues replayable across a batch of failed matches", async () => {
  const out = mkdtempSync(path.join(tmpdir(), "sim-batch-"));
  try {
    const status = await runBatch({
      games: 3,
      concurrency: 2,
      seed: 101,
      rosters: [RosterName.HUMAN, RosterName.ORC],
      gameType: "gutter-bowl",
      home: "hard",
      away: "heuristic",
      maxCommands: 1,
      record: "failures",
      html: false,
      strict: false,
      out,
    });
    const data = parseJson(readFileSync(path.join(out, "summary.json"), "utf8"), summary);
    expect(status).toBe(1);
    expect(data.perMatch.map((match) => match.seed)).toEqual([101, 102, 103]);
    expect(data.findings).toEqual([{ kind: "budget-exhausted", count: 3 }]);
    let steps = 0;
    const venues = [];
    for (const match of data.perMatch) {
      const recording = parseRecording(readFileSync(match.file, "utf8"));
      expect(recording.seed).toBe(match.seed);
      venues.push(recording.matchFormat?.venue);
      expect(recording.final.hash).toBe(match.hash);
      const replay = await replayRecording(recording);
      expect(replay.matches).toBe(true);
      steps += recording.steps.length;
    }
    expect(venues).toEqual(["gutter-sewer", "gutter-street", "gutter-sewer"]);
    expect(Object.values(data.commandCoverage).reduce((a, b) => a + b, 0)).toBe(steps);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}, 60_000);
