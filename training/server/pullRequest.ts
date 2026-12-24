import { GAME_TYPE_LABELS } from "../../src/game/variants/gameTypes";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import type {
  Candidate,
  LabResult,
  Layers,
  RoundView,
} from "../boundary/schemas";
import { weightFileOf } from "./candidates";

type KeptRound = RoundView & { baseline: Layers | null };

interface Request {
  candidate: Candidate;
  loop: string;
  rounds: readonly KeptRound[];
}

const share = (value: number) =>
  `${value < 0 ? "−" : "+"}${Math.abs(value * 100).toFixed(1)}`;
const span = ({ low, high }: { low: number; high: number }) =>
  `${share(low)} to ${share(high)}`;
const count = (value: number) => value.toLocaleString("en-GB");

function changeTable({ diff }: Candidate): string[] {
  const rows = diff.map(({ layer, weight, current, candidate }) => {
    const where =
      layer.kind === "gameType" ? GAME_TYPE_LABELS[layer.gameType] : layer.kind;
    const shipped = DEFAULT_WEIGHTS[weight];
    return `| ${where} | \`${weight}\` | ${String(current ?? shipped)} | ${String(candidate ?? shipped)} |`;
  });
  return [
    "| Game type | Weight | Now | Candidate |",
    "| --- | --- | --- | --- |",
    ...rows,
  ];
}

function flags(result: LabResult): string {
  const flagged = result.buckets.filter((b) => b.flagged);
  if (flagged.length === 0) return "No team-feature bucket was flagged.";
  const named = flagged.map(
    ({ label, change }) => `${label} ${share(change.value)} (${span(change)})`
  );
  return `Flagged: ${named.join(", ")}.`;
}

const pooledOf = ({ pooled, plain }: LabResult) =>
  plain
    ? `pooled change net of luck ${share(pooled.value)} (${span(pooled)}), plain ${share(plain.value)} (${span(plain)})`
    : `pooled change ${share(pooled.value)} (${span(pooled)})`;

function confirmation(round: KeptRound): string[] {
  const { scorecard, seeds, replications, baseline } = round;
  if (!scorecard) return [];
  const replicated = replications.flatMap(({ bucket, result }) => {
    const row = result?.buckets.find((b) => b.id === bucket);
    return row
      ? `- Replication of ${row.label}: ${share(row.change.value)} (${span(row.change)}).`
      : [];
  });
  const opponent = baseline ? "weights the round started from" : "shipped weights";
  return [
    `- Confirmation against the ${opponent}: ${pooledOf(scorecard)} in points share over ${count(scorecard.games)} games, study seeds from ${String(seeds.confirmation)}. ${flags(scorecard)}`,
    ...replicated,
  ];
}

function evidence(round: KeptRound): string[] {
  const { gradient, gameType, seeds } = round;
  const measured = gradient
    ? [
        `- Step: plus beat minus by ${share(gradient.change)} ± ${share(gradient.error).slice(1)} over ${count(gradient.games)} fleet games, seeds from ${String(seeds.gradient)}.`,
      ]
    : [];
  return [
    `### Round ${String(round.round)}, ${GAME_TYPE_LABELS[gameType]}`,
    "",
    ...measured,
    ...confirmation(round),
    `- Coverage guard: no team showed fewer distinct actions or skills in 100 team-matches beyond noise.`,
  ];
}

const lastOfEachType = (rounds: readonly KeptRound[]) =>
  rounds.filter((round, at) =>
    rounds.slice(at + 1).every((later) => later.gameType !== round.gameType)
  );

function study(id: string, kept: KeptRound): string[] {
  const { round, gameType, seeds, baseline } = kept;
  const started = baseline && {
    ...baseline,
    gameTypes: { [gameType]: baseline.gameTypes[gameType] ?? {} },
  };
  const against = started
    ? ["cat > \"$baseline\" <<'JSON'", JSON.stringify(weightFileOf(started)), "JSON"]
    : [];
  const opponent = started ? 'BB7_BASELINE_WEIGHTS="$baseline" ' : "";
  return [
    ...against,
    `BB7_BASELINE=$(git rev-parse HEAD) ${opponent}BB7_WEIGHTS="$weights" BB7_GAME_TYPE=${gameType} BB7_CONFIRMATION_SEED_BASE=${String(seeds.confirmation)} BB7_LAB_TAG=repro-${id}-round-${String(round)} BB7_STUDY_FLAGS="${seeds.flags}" scripts/coach/policy-lab/daily-driver.sh study`,
  ];
}

function reproduce(
  candidate: Candidate,
  rounds: readonly KeptRound[]
): string[] {
  const file = JSON.stringify(weightFileOf(candidate.layers), null, 2);
  const studies = lastOfEachType(rounds).flatMap((kept) =>
    study(candidate.id, kept)
  );
  return [
    "On `main` before this change. Each study repeats the last kept round of its game type, which played these weights:",
    "",
    "```sh",
    "weights=$(mktemp) baseline=$(mktemp)",
    "cat > \"$weights\" <<'JSON'",
    file,
    "JSON",
    ...studies,
    "```",
  ];
}

export function pullRequestText({ candidate, loop, rounds }: Request) {
  const types = [...new Set(rounds.map((r) => GAME_TYPE_LABELS[r.gameType]))];
  const last = rounds.at(-1);
  const kept = last ? `round ${String(last.round)}` : "a round";
  return {
    title: `feat(coach): tune ${types.join(", ")} weights from training loop ${kept}`,
    body: [
      `Sets ${String(candidate.diff.length)} weights in \`GAME_TYPE_WEIGHTS\` in \`src/simulation/ai/weights.ts\`, from candidate \`${candidate.id}\`. Training loop \`${loop}\` kept them in ${kept}.`,
      "",
      "## Weight changes",
      "",
      ...changeTable(candidate),
      "",
      "## Evidence",
      "",
      ...rounds.flatMap((round) => [...evidence(round), ""]),
      "## Reproduce",
      "",
      ...reproduce(candidate, rounds),
    ].join("\n"),
  };
}
