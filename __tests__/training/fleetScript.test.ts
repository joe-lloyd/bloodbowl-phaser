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

function script(folder: string, name: string, body: string): string {
  const file = path.join(folder, name);
  writeFileSync(file, body);
  chmodSync(file, 0o755);
  return file;
}

describe("the fleet job script", () => {
  it("fails a pairs job whose shares are still missing at its deadline", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "fleet-script-"));
    const fleet = script(folder, "fleet.sh", STALLED_FLEET);
    script(folder, "git", "#!/bin/sh\necho abc\n");
    script(folder, "sleep", "#!/bin/sh\n");
    const job = pairsJob(
      { gameType: "street-bowl", units: 1, center: "e30", plus: "e30", minus: "e30" },
      { id: "loop-1-r1-01-gradient", folder, seed: 1, fleet }
    );
    expect(job.env).toEqual({ FLEET: fleet, FLEET_SECONDS: "21600" });

    const output = execFileSync("/bin/sh", ["-c", job.script, "run", ...job.args], {
      cwd: folder,
      env: { ...job.env, FLEET_SECONDS: "1", PATH: `${folder}:/usr/bin:/bin` },
      encoding: "utf8",
      timeout: 20_000,
    });

    expect(output.trimEnd().split("\n").at(-1)).toBe("Fleet shares were still missing after 1 seconds");
    expect(readFileSync(path.join(folder, "exit"), "utf8")).toBe("1\n");
  });
});
