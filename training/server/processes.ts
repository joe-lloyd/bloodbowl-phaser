import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import type { Processes } from "./runs";

const codeOf = (error: unknown) =>
  error instanceof Error && "code" in error ? error.code : null;

export function localProcesses(
  repository: string,
  env: NodeJS.ProcessEnv
): Processes {
  return {
    launch: (folder, job) => {
      const log = openSync(path.join(folder, "log"), "a");
      const child = spawn("/bin/sh", ["-c", job.script, "run", ...job.args], {
        cwd: repository,
        detached: true,
        stdio: ["ignore", log, log],
        env: { ...env, ...job.env },
      });
      closeSync(log);
      child.unref();
      if (child.pid === undefined) throw new Error("The run did not start");
      return child.pid;
    },
    alive: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch (error: unknown) {
        return codeOf(error) === "EPERM";
      }
    },
    stop: (pid) => {
      try {
        process.kill(-pid, "SIGTERM");
      } catch (error: unknown) {
        if (codeOf(error) !== "ESRCH") throw error;
      }
    },
  };
}
