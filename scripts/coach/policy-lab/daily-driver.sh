#!/usr/bin/env bash
# Export immutable revisions, run gates and acquire replay-verified matches on Daily Driver.
set -euo pipefail
mode="${1:-full}"
case "$mode" in full|pilot|study) ;; *) echo 'Usage: daily-driver.sh [full|pilot|study]' >&2; exit 2;; esac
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
study_flags="${BB7_STUDY_FLAGS:-}"
case "$study_flags" in *[!a-z0-9.\ -]*) echo 'BB7_STUDY_FLAGS takes run.ts flags such as "--blocks 504 --stop-sure 0.99"' >&2; exit 2;; esac
case "$game_type" in sevens|street-bowl|beach-bowl|gutter-bowl) ;; *) echo 'BB7_GAME_TYPE must be sevens, street-bowl, beach-bowl or gutter-bowl' >&2; exit 2;; esac
if test "$mode" = full && test "$game_type" != sevens; then echo 'The full lab plays Sevens; run a study for other game types' >&2; exit 2; fi
case "$rosters" in *[!A-Za-z\ ,]*) echo 'BB7_ROSTERS lists roster names separated by commas' >&2; exit 2;; esac
case "$tag" in *[!a-z0-9-]*) echo 'BB7_LAB_TAG takes lowercase letters, digits and hyphens' >&2; exit 2;; esac
with_weights=no
if test -n "$weights"; then
  test -f "$weights" || { echo 'BB7_WEIGHTS must name a weight file' >&2; exit 2; }
  with_weights=yes
fi
# Optional: weights for the frozen planner a study plays against, instead of the ones its source ships.
baseline_weights="${BB7_BASELINE_WEIGHTS:-}"
with_baseline_weights=no
if test -n "$baseline_weights"; then
  test "$mode" = study || { echo 'BB7_BASELINE_WEIGHTS takes a study' >&2; exit 2; }
  test -f "$baseline_weights" || { echo 'BB7_BASELINE_WEIGHTS must name a weight file' >&2; exit 2; }
  with_baseline_weights=yes
fi
revision="$(git rev-parse HEAD)"
# The incumbent: main before this branch. Override to compare another frozen policy.
baseline="${BB7_BASELINE:-35d50ad36b8745ffe0732f09cb7cb93e07b293b3}"
case "$baseline" in *[!0-9a-f]*) echo 'BB7_BASELINE must be a full commit hash' >&2; exit 2;; esac
remote_root="/Users/joelloyd/tmp/bb7-policy-lab-${revision:0:12}-vs-${baseline:0:12}${tag:+-$tag}"
ssh -o BatchMode=yes daily-driver mkdir -p "$remote_root"
# The games never load public/, and its art is over 4 GB.
export_source() { git archive --format=tar.gz "$1" -- . ':(exclude)public'; }
# Each revision is sent, unpacked and installed once. Every lab of it links to that copy, which nothing writes to.
sources=/Users/joelloyd/tmp/bb7-sources
send_source() {
  local copy="$sources/$1.$$"
  if ssh -n daily-driver test -f "$sources/$1/ready"; then return; fi
  ssh -n daily-driver mkdir -p "$copy/source"
  export_source "$1" | ssh daily-driver "tee '$copy/source.tar.gz' | tar -xz -C '$copy/source'"
  ssh daily-driver bash -s -- "$sources" "$copy" "$1" <<'PREPARE'
set -euo pipefail
export PATH="/Users/joelloyd/.nvm/versions/node/v24.3.0/bin:$PATH"
sources="$1"; copy="$2"; revision="$3"
cd "$copy/source"
pnpm install --frozen-lockfile --ignore-scripts > "$copy/install.log" 2>&1
touch "$copy/ready"
ln -sh "$copy" "$sources/$revision" 2>/dev/null || true
find "$sources" -mindepth 1 -maxdepth 1 -type d -mtime +2 -exec rm -rf {} +
find "$sources" -mindepth 1 -maxdepth 1 -type l ! -exec test -e {} ';' -delete
PREPARE
}
send_source "$revision"
if test "$baseline" != "$revision"; then send_source "$baseline"; fi
# A finished run drops its code copies, so recovery takes the source from git again.
if test -n "$reuse_root" && ! ssh -n daily-driver test -d "$reuse_root/candidate"; then
  reuse_revision="${reuse_root##*bb7-policy-lab-}"
  ssh -n daily-driver mkdir "$reuse_root/candidate"
  export_source "${reuse_revision%%-*}" | ssh daily-driver "tee '$reuse_root/candidate-source.tar.gz' | tar -xz -C '$reuse_root/candidate'"
fi
if test "$with_weights" = yes; then ssh daily-driver "cat > '$remote_root/candidate-weights.json'" < "$weights"; fi
if test "$with_baseline_weights" = yes; then ssh daily-driver "cat > '$remote_root/baseline-weights.json'" < "$baseline_weights"; fi
ssh daily-driver bash -s -- "$remote_root" "$revision" "$baseline" "$mode" "${reuse_root:--}" "${confirmation_override:-auto}" "${heuristic_override:-auto}" "$with_weights" "$game_type" "$(printf %q "${rosters:--}")" "$sources" "$(printf %q "${study_flags:--}")" "$with_baseline_weights" <<'REMOTE'
set -euo pipefail
export PATH="/Users/joelloyd/.nvm/versions/node/v24.3.0/bin:$PATH"
lab_root="$1"; revision="$2"; baseline="$3"; mode="$4"; reuse_root="$5"; with_weights="$8"; game_type="$9"; rosters="${10}"; sources="${11}"; study_flags="${12}"; with_baseline_weights="${13}"
if test "$reuse_root" = -; then reuse_root=""; fi
link_source() {
  touch "$sources/$2/"
  ln -sfh "$sources/$2/source" "$lab_root/$1"
  cp "$sources/$2/source.tar.gz" "$lab_root/$1-source.tar.gz"
}
link_source candidate "$revision"
link_source frozen "$baseline"
cd "$lab_root/candidate"
# The contract tests depend on the source alone, so a revision that passed them once keeps its receipt.
passed="$sources/$revision/contracts"
if ! test -f "$passed/gate.json"; then
  pnpm exec tsx scripts/coach/policy-lab/gate.ts "$lab_root/contracts"
  mkdir -p "$passed"
  cp -R "$lab_root/contracts/." "$passed"
else
  mkdir -p "$lab_root/contracts"
  cp -R "$passed/." "$lab_root/contracts"
fi
confirmation_seed="$6"
if test "$confirmation_seed" = auto; then confirmation_seed=$((31000000 + 16#${revision:0:6} * 100)); fi
heuristic_seed="$7"
if test "$heuristic_seed" = auto; then heuristic_seed=$((confirmation_seed + 2000000)); fi
# The source archives stay beside the run, so a finished run needs no unpacked copies.
finish() {
  cd "$lab_root"
  rm -rf candidate frozen
  printf 'Saved lab evidence: %s\n' "$lab_root"
}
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
if test "$with_baseline_weights" = yes; then common+=(--baseline-weights "$lab_root/baseline-weights.json"); fi
# A study plays fresh seeds of one game type, kept to the named rosters' games when any are named.
if test "$mode" = study; then
  if test "$rosters" = -; then focus=(); else focus=(--rosters "$rosters"); fi
  if test "$study_flags" = -; then study_flags=""; fi
  run_stage study ${focus[@]+"${focus[@]}"} --no-plans $study_flags --seed-base "$confirmation_seed" --out "$lab_root/study"
  python3 scripts/coach/policy-study/report.py --run "$lab_root/study" --out "$lab_root/reports/study"
  python3 scripts/coach/policy-lab/check.py "$lab_root/reports/study"
  pnpm exec tsx scripts/coach/training-loop/variety.ts "$lab_root/study" > "$lab_root/reports/study/variety.json"
  python3 scripts/coach/policy-lab/report.py "$lab_root"
  finish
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
finish
REMOTE
