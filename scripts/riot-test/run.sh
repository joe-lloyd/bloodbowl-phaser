set -uo pipefail
export PATH="$HOME/.cargo/bin:$PATH" CI=1 E2E=1 E2E_PORT=5997 VITE_CONFIG_NATIVE_IGNORE_WARNING=true
rm -rf e2e-results/riot; mkdir -p e2e-results/riot; cp "$1" e2e/browser/riot-film.e2e.ts
pnpm exec vite build --mode e2e > e2e-results/riot/build.log 2>&1 || { tail -50 e2e-results/riot/build.log; exit 1; }
pnpm exec playwright test --project=browser-gameplay --workers="${2:-1}" --retries=0 --reporter=line e2e/browser/riot-film.e2e.ts 2>&1 | sed 's/\x1b\[[0-9;]*[A-Za-z]//g' | grep -vE "^\s*$|^\[[0-9]+/" | tail -40
cat e2e-results/riot/report.txt; cd e2e-results/riot
for d in */; do d=${d%/}; ffmpeg -v error -y -f concat -safe 0 -i $d/list.txt -vf "fps=30,scale='min(780,iw)':-2,format=yuv420p" -c:v libx264 -crf 24 -preset slow -movflags +faststart $d.mp4 2>&1 | tail -3
ffmpeg -v error -y -i $d.mp4 -vf "fps=2,scale=200:-1,tile=12x4" -frames:v 1 $d-strip.jpg; ffmpeg -v error -y -ss "$(cat $d/poster.txt)" -i $d.mp4 -frames:v 1 -q:v 3 $d.jpg; rm -rf $d; done; ls -la; rm -f ../riot.tar; tar cf ../riot.tar *
