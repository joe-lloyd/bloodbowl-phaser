import path from "node:path";
import type { GameType } from "../../src/game/variants/gameTypes";
import type { LabKind, LabRequest, RunRequest } from "../boundary/schemas";

export interface Job {
  script: string;
  args: string[];
  env: Record<string, string>;
}

const LAB = String.raw`dir=$1 mode=$2 stage=$3
(
  set -e
  BB7_BASELINE=$(git rev-parse HEAD) scripts/coach/policy-lab/daily-driver.sh "$mode"
  root=$(sed -n 's/^Saved lab evidence: //p' "$dir/log" | tail -n 1)
  mkdir -p "$dir/report"
  ssh -o BatchMode=yes daily-driver "cd '$root/reports/$stage' && tar -cf - team-games.csv \$(ls variety.json 2>/dev/null)" | tar -xf - -C "$dir/report"
)
echo $? > "$dir/exit"`;

const FLEET = String.raw`dir=$1 name=$2 kind=$3 games=$4 seed=$5
shift 5
runs=$(dirname "$FLEET")/runs/$name
remote="ssh -n -o BatchMode=yes -o ConnectTimeout=10"
running() {
  case $2 in
    mac|linux) $remote "$1" "pgrep -f -- '[f]leet/$3'" > /dev/null; test $? -ne 1 ;;
    heavy) pgrep -f -- "[f]leet/$3" > /dev/null ;;
    *) true ;;
  esac
}
first_error() {
  case $2 in
    heavy) grep -m 1 '^Error' "sim-results/fleet/$3.log" ;;
    *) $remote "$1" "grep -m 1 '^Error' ~/heavy-dd/trees/$(printf %.12s "$sha")/sim-results/fleet/$3.log" ;;
  esac
}
(
  set -e
  "$FLEET" sync "$PWD"
  "$FLEET" run "$name" "$games" "$seed" -- "$@"
  read sha tree < "$runs/sha"
  test "$sha" = "$(git rev-parse HEAD)" || { echo "Another fleet sync replaced this tree while the run started"; exit 1; }
  ends=0
  test -z "$FLEET_SECONDS" || ends=$(($(date +%s) + FLEET_SECONDS))
  while :; do
    stopped=$(while read host os out count first; do running "$host" "$os" "$out" || echo "$host $os $out"; done < "$runs/shares")
    "$FLEET" status "$name" > "$dir/status"
    played=0 total=0 dead=
    while read host os out count first; do
      total=$((total + count))
      if grep -qx "$out done" "$dir/status"; then played=$((played + count))
      elif echo "$stopped" | grep -qx "$host $os $out"; then dead="$host $os $out"; fi
    done < "$runs/shares"
    echo "{\"done\":$played,\"total\":$total}"
    test "$played" -lt "$total" || break
    if test -n "$dead"; then set -- $dead; echo "The $3 share on $1 stopped without a result: $(first_error "$@" || true)"; exit 1; fi
    if test "$ends" -gt 0 && test "$(date +%s)" -ge "$ends"; then echo "Fleet shares were still missing after $FLEET_SECONDS seconds"; exit 1; fi
    sleep 5
  done
  "$FLEET" collect "$name"
  case $kind in
    coverage) pnpm exec tsx scripts/coach/action-coverage/merge.ts "$dir/coverage.json" "$runs/$name"-*.json ;;
    bench) pnpm exec tsx "$@" --out "$dir/bench.json" "$runs/$name"-*.json ;;
    pairs) cat "$runs/$name"-*.json > "$dir/pairs.jsonl" ;;
  esac
)
echo $? > "$dir/exit"`;

export const STOP = String.raw`id=$1 remote="ssh -n -o BatchMode=yes -o ConnectTimeout=10"
$remote daily-driver "pkill -f -- '[-]$id/'"
pkill -f -- "[f]leet/$id-"
sed -n '/^HOSTS=(/,/^)/s/^ *"\([a-z-]*\) *\([a-z]*\) .*/\1 \2/p' "$FLEET" | while read host os; do
  case $os in
    win) $remote "$host" "powershell -NoProfile -Command \"Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*fleet*$id-*' } | Invoke-CimMethod -MethodName Terminate\"" ;;
    *) $remote "$host" "pkill -f -- '[f]leet/$id-'" ;;
  esac
done
exit 0`;

export const COVERAGE_SEED = 2_000_000;
const COVERAGE_SCRIPT = "scripts/coach/action-coverage/run.ts";
const BENCH_SCRIPT = "scripts/coach/four-seat-bench.ts";
const PAIRS_SCRIPT = "scripts/coach/training-loop/pairs.ts";
export const BENCH_SEED = 1;

const LAB_STAGES: Record<LabKind, readonly string[]> = {
  pilot: ["pilot"],
  full: [
    "pilot",
    "confirmation",
    "standard",
    "persistent",
    "heuristic",
    "hard-sentinel",
  ],
  study: ["study"],
};

export function stagesOf(request: RunRequest): readonly string[] {
  switch (request.kind) {
    case "pilot":
    case "full":
    case "study":
      return LAB_STAGES[request.kind];
    case "coverage":
    case "bench":
      return ["fleet"];
  }
}

export const resultStage = (kind: LabKind) =>
  kind === "full" ? "confirmation" : kind;

export const labGameType = (request: LabRequest): GameType =>
  request.kind === "full" ? "sevens" : request.gameType;

export interface JobContext {
  id: string;
  folder: string;
  seed: number | null;
  fleet: string;
}

interface LabPlan {
  mode: LabKind;
  gameType: GameType;
  rosters: readonly string[];
  flags?: string;
  baseline?: string;
}

export const BASELINE = "baseline.json";
const LOOP_STUDY = "--replay-every 20";
const CONFIRMATION = `${LOOP_STUDY} --blocks 504 --stop-sure 0.99`;

function labJob(
  { mode, gameType, rosters, flags = "", baseline = "" }: LabPlan,
  context: JobContext
): Job {
  const { id, folder, seed } = context;
  const seeds =
    seed === null
      ? {}
      : {
          BB7_CONFIRMATION_SEED_BASE: String(seed),
          BB7_HEURISTIC_SEED_BASE: String(seed + 2_000_000),
        };
  return {
    script: LAB,
    args: [folder, mode, resultStage(mode)],
    env: {
      ...seeds,
      BB7_WEIGHTS: path.join(folder, "candidate.json"),
      BB7_LAB_TAG: id,
      BB7_GAME_TYPE: gameType,
      BB7_ROSTERS: rosters.join(","),
      BB7_STUDY_FLAGS: flags,
      BB7_BASELINE_WEIGHTS: baseline,
    },
  };
}

export const studyJob = (
  gameType: GameType,
  rosters: readonly string[],
  context: JobContext
) =>
  labJob(
    {
      mode: "study",
      gameType,
      rosters,
      flags: rosters.length === 0 ? CONFIRMATION : LOOP_STUDY,
      baseline: path.join(context.folder, BASELINE),
    },
    context
  );

interface Fleet {
  kind: "coverage" | "bench" | "pairs";
  games: number;
  play: readonly string[];
}

const PAIRS_SECONDS = 6 * 60 * 60;

function fleetJob({ kind, games, play }: Fleet, context: JobContext): Job {
  const { folder, id, seed, fleet } = context;
  const limit = kind === "pairs" ? { FLEET_SECONDS: String(PAIRS_SECONDS) } : {};
  return {
    script: FLEET,
    args: [folder, id, kind, String(games), String(seed), ...play],
    env: { FLEET: fleet, ...limit },
  };
}

interface Pairs {
  gameType: GameType;
  units: number;
  plus: string;
  minus: string;
}

export function pairsJob(pairs: Pairs, context: JobContext): Job {
  const { gameType, units, plus, minus } = pairs;
  const play = [PAIRS_SCRIPT, "--game-type", gameType];
  const sides = ["--plus", plus, "--minus", minus];
  return fleetJob(
    { kind: "pairs", games: units, play: [...play, ...sides] },
    context
  );
}

export function jobFor(request: RunRequest, context: JobContext): Job {
  switch (request.kind) {
    case "pilot":
    case "full":
    case "study": {
      const rosters = request.kind === "study" ? request.rosters : [];
      const gameType = labGameType(request);
      return labJob({ mode: request.kind, gameType, rosters }, context);
    }
    case "coverage": {
      const play = [COVERAGE_SCRIPT, "--game-type", request.gameType];
      return fleetJob(
        { kind: "coverage", games: request.games, play },
        context
      );
    }
    case "bench": {
      const { coach, vs, games } = request;
      const play = [BENCH_SCRIPT, "--coach", coach, "--vs", vs];
      return fleetJob({ kind: "bench", games, play }, context);
    }
  }
}
