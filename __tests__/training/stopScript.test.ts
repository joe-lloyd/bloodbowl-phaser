import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STOP } from "../../training/server/jobs";

const FLEET_SCRIPT = [
  "#!/bin/zsh",
  "HOSTS=(",
  '  "daily-driver mac   2 32"',
  '  "jellybingus  win   1 2"',
  '  "hasaki       heavy 1 4"',
  '  "labroomsmac  linux 1 1"',
  ")",
  'RSYNC_EXCLUDES=(--exclude node_modules)',
  '  "$tree/" "${host}:$t/"',
].join("\n");

function stopCalls(id: string): string[] {
  const folder = mkdtempSync(path.join(tmpdir(), "stop-script-"));
  const calls = path.join(folder, "calls");
  for (const tool of ["ssh", "pkill"]) {
    const file = path.join(folder, tool);
    writeFileSync(file, `#!/bin/sh\necho "${tool} $*" >> "${calls}"\n`);
    chmodSync(file, 0o755);
  }
  const fleet = path.join(folder, "fleet.sh");
  writeFileSync(fleet, FLEET_SCRIPT);
  execFileSync("/bin/sh", ["-c", STOP, "run", id], {
    env: { PATH: `${folder}:/usr/bin:/bin`, FLEET: fleet },
  });
  return readFileSync(calls, "utf8").trimEnd().split("\n");
}

describe("the stop script", () => {
  it("stops the job on every fleet host when the run wrote no shares", () => {
    const ssh = "ssh -n -o BatchMode=yes -o ConnectTimeout=10";
    expect(stopCalls("loop-7")).toEqual([
      `${ssh} daily-driver pkill -f -- '[-]loop-7/'`,
      "pkill -f -- [f]leet/loop-7-",
      `${ssh} daily-driver pkill -f -- '[f]leet/loop-7-'`,
      `${ssh} jellybingus powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*fleet*loop-7-*' } | Invoke-CimMethod -MethodName Terminate"`,
      `${ssh} hasaki pkill -f -- '[f]leet/loop-7-'`,
      `${ssh} labroomsmac pkill -f -- '[f]leet/loop-7-'`,
    ]);
  });
});
