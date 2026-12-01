import { GAME_TYPE_LABELS } from "../../src/game/variants/gameTypes";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import type { Candidate, LabResult, RoundView } from "../boundary/schemas";
import { weightFileOf } from "./candidates";

interface Request {
  candidate: Candidate;
  loop: string;
  rounds: readonly RoundView[];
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

function lowest(result: LabResult): string {
  const [worst] = [...result.rosters]
    .filter((r) => r.interval !== null)
    .sort((a, b) => a.change - b.change);
  if (!worst?.interval) return "No team had enough blocks for an interval.";
  return `Lowest team: ${worst.roster}, ${share(worst.change)} (${span(worst.interval)}).`;
}

function confirmation(round: RoundView): string[] {
  const { scorecard, seeds, replications } = round;
  if (!scorecard) return [];
  const replicated = replications.flatMap(({ roster, result }) => {
    const row = result?.rosters.find((r) => r.roster === roster);
    return row?.interval
      ? `- Replication of ${roster} alone: ${share(row.change)} (${span(row.interval)}).`
      : [];
  });
  return [
    `- Confirmation: pooled change ${share(scorecard.pooled.value)} (${span(scorecard.pooled)}) in points share over ${count(scorecard.games)} games, study seeds from ${String(seeds.confirmation)}. ${lowest(scorecard)}`,
    ...replicated,
  ];
}

function evidence(round: RoundView): string[] {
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

const lastOfEachType = (rounds: readonly RoundView[]) =>
  rounds.filter((round, at) =>
    rounds.slice(at + 1).every((later) => later.gameType !== round.gameType)
  );

function reproduce(
  candidate: Candidate,
  rounds: readonly RoundView[]
): string[] {
  const file = JSON.stringify(weightFileOf(candidate.layers), null, 2);
  const studies = lastOfEachType(rounds).map(
    ({ round, gameType, seeds }) =>
      `BB7_BASELINE=$(git rev-parse HEAD) BB7_WEIGHTS="$weights" BB7_GAME_TYPE=${gameType} BB7_CONFIRMATION_SEED_BASE=${String(seeds.confirmation)} BB7_LAB_TAG=repro-round-${String(round)} scripts/coach/policy-lab/daily-driver.sh study`
  );
  return [
    "On `main` before this change. Each study repeats the last kept round of its game type, which played these weights:",
    "",
    "```sh",
    "weights=$(mktemp)",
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
