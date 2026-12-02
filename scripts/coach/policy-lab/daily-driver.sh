#!/usr/bin/env bash
# Export immutable revisions, run gates and acquire replay-verified matches on Daily Driver.
set -euo pipefail
mode="${1:-full}"
case "$mode" in full|pilot|study|one-sided) ;; *) echo 'Usage: daily-driver.sh [full|pilot|study|one-sided]' >&2; exit 2;; esac
cd "$(git rev-parse --show-toplevel)"
if ! git diff --quiet HEAD || test -n "$(git ls-files --others --exclude-standard)"; then
  echo 'Commit acquisition inputs before exporting them.' >&2
  exit 2
fi
reuse_root="${BB7_REUSE_ROOT:-}"
confirmation_override="${BB7_CONFIRMATION_SEED_BASE:-}"
heuristic_override="${BB7_HEURISTIC_SEED_BASE:-}"
case "$reuse_root" in *[!a-zA-Z0-9/_.-]*) echo 'Invalid recovery path' >&2; exit 2;; esac
for seed in "$confirmation_override" "$heuristic_override"; do
  case "$seed" in *[!0-9]*) echo 'Seed overrides must be nonnegative integers' >&2; exit 2;; esac
done
# Optional: a candidate weight file, a game type, a study's rosters and a tag for this run's folder.
weights="${BB7_WEIGHTS:-}"
game_type="${BB7_GAME_TYPE:-sevens}"
rosters="${BB7_ROSTERS:-}"
tag="${BB7_LAB_TAG:-}"
case "$game_type" in sevens|street-bowl|beach-bowl|gutter-bowl) ;; *) echo 'BB7_GAME_TYPE must be sevens, street-bowl, beach-bowl or gutter-bowl' >&2; exit 2;; esac
if test "$mode" = full && test "$game_type" != sevens; then echo 'The full lab plays Sevens; run a study for other game types' >&2; exit 2; fi
case "$rosters" in *[!A-Za-z\ ,]*) echo 'BB7_ROSTERS lists roster names separated by commas' >&2; exit 2;; esac
case "$tag" in *[!a-z0-9-]*) echo 'BB7_LAB_TAG takes lowercase letters, digits and hyphens' >&2; exit 2;; esac
with_weights=no
if test "$mode" = one-sided && test -n "$weights"; then echo 'The one-sided pilot plays Hard, which takes no weight file' >&2; exit 2; fi
if test -n "$weights"; then
  test -f "$weights" || { echo 'BB7_WEIGHTS must name a weight file' >&2; exit 2; }
  with_weights=yes
fi
revision="$(git rev-parse HEAD)"
# The incumbent: main before this branch. Override to compare another frozen policy.
baseline="${BB7_BASELINE:-35d50ad36b8745ffe0732f09cb7cb93e07b293b3}"
case "$baseline" in *[!0-9a-f]*) echo 'BB7_BASELINE must be a full commit hash' >&2; exit 2;; esac
remote_root="/Users/joelloyd/tmp/bb7-policy-lab-${revision:0:12}-vs-${baseline:0:12}${tag:+-$tag}"
ssh -o BatchMode=yes daily-driver mkdir -p "$remote_root/candidate" "$remote_root/frozen"
git archive --format=tar.gz HEAD | ssh daily-driver "tee '$remote_root/candidate-source.tar.gz' | tar -xz -C '$remote_root/candidate'"
git archive --format=tar.gz "$baseline" | ssh daily-driver "tee '$remote_root/frozen-source.tar.gz' | tar -xz -C '$remote_root/frozen'"
if test "$with_weights" = yes; then ssh daily-driver "cat > '$remote_root/candidate-weights.json'" < "$weights"; fi
ssh daily-driver bash -s -- "$remote_root" "$revision" "$baseline" "$mode" "${reuse_root:--}" "${confirmation_override:-auto}" "${heuristic_override:-auto}" "$with_weights" "$game_type" "$(printf %q "${rosters:--}")" <<'REMOTE'
set -euo pipefail
export PATH="/Users/joelloyd/.nvm/versions/node/v24.3.0/bin:$PATH"
lab_root="$1"; revision="$2"; baseline="$3"; mode="$4"; reuse_root="$5"; with_weights="$8"; game_type="$9"; rosters="${10}"
if test "$reuse_root" = -; then reuse_root=""; fi
cd "$lab_root/candidate"
for source_root in "$lab_root/candidate" "$lab_root/frozen"; do
  if ! test -d "$source_root/node_modules"; then
    (cd "$source_root" && pnpm install --frozen-lockfile --ignore-scripts > "$lab_root/install-$(basename "$source_root").log" 2>&1)
  fi
done
pnpm exec tsx scripts/coach/policy-lab/gate.ts "$lab_root/contracts"
confirmation_seed="$6"
if test "$confirmation_seed" = auto; then confirmation_seed=$((31000000 + 16#${revision:0:6} * 100)); fi
heuristic_seed="$7"
if test "$heuristic_seed" = auto; then heuristic_seed=$((confirmation_seed + 2000000)); fi
run_stage() {
  local stage="$1"
  shift
  if test -n "$reuse_root" && test -f "$reuse_root/$stage/manifest.json"; then
    pnpm exec tsx scripts/coach/policy-study/run.ts "${common[@]}" --reuse-run "$reuse_root/$stage" --reuse-source "$reuse_root/candidate" "$@"
  else
    pnpm exec tsx scripts/coach/policy-study/run.ts "${common[@]}" "$@"
  fi
}
persistent_seed=$((confirmation_seed + 1000000))
standard_seed=$((confirmation_seed + 3000000))
# Which plays each policy chose and what followed, with watchable moments and fouls.
plays() {
  pnpm exec tsx scripts/coach/policy-lab/usage.ts "$lab_root/$1"
  pnpm exec tsx scripts/coach/policy-lab/moments.ts "$lab_root/$1"
  pnpm exec tsx scripts/coach/policy-lab/fouls.ts "$lab_root/$1"
  # Confirmation pools both sides, which play the same planner. Standard scores only itself.
  pnpm exec tsx scripts/coach/policy-lab/scorecard.ts "$lab_root" "$1" ${2:-}
  rm -rf "$lab_root/reports/$1/moments"
  cp -R "$lab_root/$1/moments" "$lab_root/reports/$1/moments"
}
common=(--lab --baseline "$lab_root/frozen" --baseline-revision "$baseline" --revision "$revision" --workers 8)
if test "$game_type" != sevens; then common+=(--game-type "$game_type"); fi
if test "$with_weights" = yes; then common+=(--weights "$lab_root/candidate-weights.json"); fi
# One-sided Hard pilot: the candidate's Hard and the frozen Hard each play the frozen planner on 10 pairs per game type.
# The seeds come from the frozen revision, so the frozen arm is played once per revision and reused. A screen only.
if test "$mode" = one-sided; then
  if ! test -f "$lab_root/frozen/scripts/coach/policy-study/candidate.ts"; then
    echo 'The frozen revision predates --candidate hard, so it cannot play the frozen arm' >&2; exit 2
  fi
  one_sided_seed=$((35000000 + 16#${baseline:0:6} * 100))
  arm=(--lab --candidate hard --opponent planner --blocks 10 --baseline "$lab_root/frozen" --baseline-revision "$baseline" --workers 8)
  pairs=()
  index=0
  for type in sevens street-bowl gutter-bowl beach-bowl; do
    seed=$((one_sided_seed + index * 1000000))
    index=$((index + 1))
    frozen_arm="/Users/joelloyd/tmp/bb7-one-sided-frozen/$baseline-$type-$seed"
    (cd "$lab_root/frozen" && pnpm exec tsx scripts/coach/policy-study/run.ts "${arm[@]}" --revision "$baseline" --game-type "$type" --seed-base "$seed" --out "$frozen_arm")
    pnpm exec tsx scripts/coach/policy-study/run.ts "${arm[@]}" --revision "$revision" --game-type "$type" --seed-base "$seed" --out "$lab_root/one-sided-$type"
    candidate_report="$lab_root/reports/one-sided-$type"
    frozen_report="$lab_root/reports/one-sided-frozen-$type"
    python3 scripts/coach/policy-study/report.py --run "$lab_root/one-sided-$type" --out "$candidate_report"
    python3 scripts/coach/policy-study/report.py --run "$frozen_arm" --out "$frozen_report"
    python3 scripts/coach/policy-lab/check.py "$candidate_report"
    python3 scripts/coach/policy-lab/check.py "$frozen_report"
    pairs+=("$candidate_report=$frozen_report")
  done
  (cd scripts/coach/policy-study && python3 -B one_sided.py "${pairs[@]}") | tee "$lab_root/reports/one-sided.txt"
  printf 'Saved lab evidence: %s\n' "$lab_root"
  exit 0
fi
# A study plays fresh seeds of one game type, kept to the named rosters' games when any are named.
if test "$mode" = study; then
  if test "$rosters" = -; then focus=(); else focus=(--rosters "$rosters"); fi
  run_stage study ${focus[@]+"${focus[@]}"} --seed-base "$confirmation_seed" --out "$lab_root/study"
  python3 scripts/coach/policy-study/report.py --run "$lab_root/study" --out "$lab_root/reports/study"
  python3 scripts/coach/policy-lab/check.py "$lab_root/reports/study"
  pnpm exec tsx scripts/coach/training-loop/variety.ts "$lab_root/study" > "$lab_root/reports/study/variety.json"
  python3 scripts/coach/policy-lab/report.py "$lab_root"
  printf 'Saved lab evidence: %s\n' "$lab_root"
  exit 0
fi
run_stage pilot --smoke --blocks 24 --out "$lab_root/pilot"
python3 scripts/coach/policy-study/report.py --run "$lab_root/pilot" --out "$lab_root/reports/pilot"
# Acquisition quality is a gate. Strength is measured, never required to be positive.
python3 scripts/coach/policy-lab/check.py "$lab_root/reports/pilot"
if test "$game_type" = sevens; then plays pilot; fi
python3 scripts/coach/policy-lab/report.py "$lab_root"
if test "$mode" = full; then
  run_stage confirmation --seed-base "$confirmation_seed" --out "$lab_root/confirmation"
  cp "$lab_root/"*-source.tar.gz "$lab_root/confirmation/"
  if test -n "$reuse_root"; then cp "$reuse_root/candidate-source.tar.gz" "$lab_root/confirmation/recovered-policy-source.tar.gz"; fi
  python3 scripts/coach/policy-study/report.py --run "$lab_root/confirmation" --out "$lab_root/reports/confirmation"
  python3 scripts/coach/policy-lab/check.py "$lab_root/reports/confirmation" --require-natural-pass
  pnpm exec tsx scripts/coach/policy-lab/outcomes.ts "$lab_root/confirmation"
  plays confirmation
  # Standard plays the same schedule with its game plans and close-call variety.
  run_stage standard --candidate standard --seed-base "$standard_seed" --out "$lab_root/standard"
  python3 scripts/coach/policy-study/report.py --run "$lab_root/standard" --out "$lab_root/reports/standard"
  python3 scripts/coach/policy-lab/check.py "$lab_root/reports/standard"
  pnpm exec tsx scripts/coach/policy-lab/outcomes.ts "$lab_root/standard"
  plays standard --candidate-only
  # Persistent fixtures test preservation without claiming to simulate a career.
  run_stage persistent --league --base-only --seed-base "$persistent_seed" --out "$lab_root/persistent"
  python3 scripts/coach/policy-study/report.py --run "$lab_root/persistent" --out "$lab_root/reports/persistent"
  python3 scripts/coach/policy-lab/check.py "$lab_root/reports/persistent"
  pnpm exec tsx scripts/coach/policy-lab/outcomes.ts "$lab_root/persistent"
  run_stage heuristic --base-only --blocks 54 --opponent heuristic --seed-base "$heuristic_seed" --out "$lab_root/heuristic"
  python3 scripts/coach/policy-study/report.py --run "$lab_root/heuristic" --out "$lab_root/reports/heuristic"
  python3 scripts/coach/policy-lab/check.py "$lab_root/reports/heuristic"
  run_stage hard-sentinel --base-only --smoke --blocks 2 --opponent hard --out "$lab_root/hard-sentinel"
  python3 scripts/coach/policy-study/report.py --run "$lab_root/hard-sentinel" --out "$lab_root/reports/hard-sentinel"
  python3 scripts/coach/policy-lab/check.py "$lab_root/reports/hard-sentinel"
fi
python3 scripts/coach/policy-lab/report.py "$lab_root"
printf 'Saved lab evidence: %s\n' "$lab_root"
REMOTE
