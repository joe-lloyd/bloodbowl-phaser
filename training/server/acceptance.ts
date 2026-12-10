import type { GuardRow, LabResult } from "../boundary/schemas";
import { narrower } from "./coverageGuard";

export type Flagged = LabResult["buckets"][number];

interface Replication {
  bucket: string;
  result: LabResult;
}

interface Evidence {
  confirmation: LabResult;
  guard: readonly GuardRow[];
  replications: readonly Replication[];
}

type Verdict =
  | { kind: "accept"; reason: string }
  | { kind: "reject"; reason: string }
  | { kind: "replicate"; bucket: Flagged };

const points = (value: number) => (value * 100).toFixed(1);

function replicated(bucket: string, replications: readonly Replication[]) {
  const run = replications.find((r) => r.bucket === bucket);
  if (!run) return null;
  const row = run.result.buckets.find((b) => b.id === bucket);
  return { stands: row === undefined || row.change.high < 0 };
}

export function judgeStep({
  confirmation,
  guard,
  replications,
}: Evidence): Verdict {
  const { pooled } = confirmation;
  if (pooled.value < 0)
    return {
      kind: "reject",
      reason: `The pooled change net of luck is ${points(pooled.value)}, below zero.`,
    };
  for (const row of guard) {
    const kind = narrower(row);
    if (kind)
      return {
        kind: "reject",
        reason: `${row.roster} uses fewer distinct ${kind} per 100 team-matches.`,
      };
  }
  const flagged = confirmation.buckets.filter((b) => b.flagged);
  for (const bucket of flagged) {
    const replication = replicated(bucket.id, replications);
    if (!replication) return { kind: "replicate", bucket };
    if (replication.stands)
      return {
        kind: "reject",
        reason: `${bucket.label} is wholly below zero in the confirmation and its replication.`,
      };
  }
  const cleared = flagged.map((b) => b.label).join(", ");
  return {
    kind: "accept",
    reason:
      cleared === ""
        ? "It passes the ship rule and the coverage guard."
        : `It passes the ship rule and the coverage guard; replication cleared ${cleared}.`,
  };
}
