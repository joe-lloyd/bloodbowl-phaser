import type { GuardRow, LabResult } from "../boundary/schemas";
import { narrower } from "./coverageGuard";

interface Replication {
  roster: string;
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
  | { kind: "replicate"; roster: string };

const points = (value: number) => (value * 100).toFixed(1);

const isBelow = (interval: { high: number } | null) =>
  interval !== null && interval.high < 0;

function replicated(roster: string, replications: readonly Replication[]) {
  const run = replications.find((r) => r.roster === roster);
  if (!run) return null;
  const row = run.result.rosters.find((r) => r.roster === roster);
  return { stands: isBelow(row?.interval ?? null) };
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
      reason: `The pooled change is ${points(pooled.value)}, below zero.`,
    };
  for (const row of guard) {
    const kind = narrower(row);
    if (kind)
      return {
        kind: "reject",
        reason: `${row.roster} uses fewer distinct ${kind} per 100 team-matches.`,
      };
  }
  const flagged = confirmation.rosters.filter((r) => isBelow(r.interval));
  for (const { roster } of flagged) {
    const replication = replicated(roster, replications);
    if (!replication) return { kind: "replicate", roster };
    if (replication.stands)
      return {
        kind: "reject",
        reason: `${roster} is wholly below zero in the confirmation and its replication.`,
      };
  }
  const cleared = flagged.map((r) => r.roster).join(", ");
  return {
    kind: "accept",
    reason:
      cleared === ""
        ? "It passes the ship rule and the coverage guard."
        : `It passes the ship rule and the coverage guard; replication cleared ${cleared}.`,
  };
}
