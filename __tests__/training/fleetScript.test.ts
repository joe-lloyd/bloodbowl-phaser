import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pairsJob } from "../../training/server/jobs";

const STALLED_FLEET = `#!/bin/sh
runs="$(dirname "$0")/runs/$2"
case $1 in
  run) mkdir -p "$runs"; echo "abc /tmp" > "$runs/sha"; echo "labroomsmac linux $2-labroomsmac-1.json 8 1" > "$runs/shares" ;;
  status) echo "$2-labroomsmac-1.json running" ;;
esac
`;

const SHARE_RUNNING = `#!/bin/sh
echo 4242
`;

const SHARE_CRASHED = `#!/bin/sh
case "$*" in
  *pgrep*) exit 1 ;;
  *"grep -m 1 '^Error' ~/heavy-dd/trees/abc/sim-results/fleet/loop-1-r1-01-gradient-labroomsmac-1.json.log"*)
    echo "Error: seed 5: Error: Block decision players must be on the pitch" ;;
esac
`;

function script(folder: string, name: string, body: string): string {
  const file = path.join(folder, name);
  writeFileSync(file, body);
  chmodSync(file, 0o755);
  return file;
}

function runPairs(ssh: string) {
  const folder = mkdtempSync(path.join(tmpdir(), "fleet-script-"));
  const fleet = script(folder, "fleet.sh", STALLED_FLEET);
  script(folder, "git", "#!/bin/sh\necho abc\n");
  script(folder, "sleep", "#!/bin/sh\n");
  script(folder, "ssh", ssh);
  const job = pairsJob(
    { gameType: "street-bowl", units: 1, center: "e30", plus: "e30", minus: "e30" },
    { id: "loop-1-r1-01-gradient", folder, seed: 1, fleet }
  );
  const output = execFileSync("/bin/sh", ["-c", job.script, "run", ...job.args], {
    cwd: folder,
    env: { ...job.env, FLEET_SECONDS: "1", PATH: `${folder}:/usr/bin:/bin` },
    encoding: "utf8",
    timeout: 20_000,
  });
  return {
    env: job.env,
    fleet,
    lastLine: output.trimEnd().split("\n").at(-1),
    exit: readFileSync(path.join(folder, "exit"), "utf8"),
  };
}

describe("the fleet job script", () => {
  it("fails a pairs job whose shares are still missing at its deadline", () => {
    const run = runPairs(SHARE_RUNNING);

    expect(run.env).toEqual({ FLEET: run.fleet, FLEET_SECONDS: "21600" });
    expect(run.lastLine).toBe("Fleet shares were still missing after 1 seconds");
    expect(run.exit).toBe("1\n");
  });

  it("fails a job at once when a share stopped without writing its result", () => {
    const run = runPairs(SHARE_CRASHED);

    expect(run.lastLine).toBe(
      "The loop-1-r1-01-gradient-labroomsmac-1.json share on labroomsmac stopped without a result: Error: seed 5: Error: Block decision players must be on the pitch"
    );
    expect(run.exit).toBe("1\n");
  });
});
