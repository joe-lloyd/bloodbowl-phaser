import { spawn } from "node:child_process";
import { Socket } from "node:net";
import { createInterface } from "node:readline";

interface Pending {
  resolve: (line: string) => void;
  reject: (error: Error) => void;
}

export function simulatorProcess(executable: string) {
  const child = spawn(executable, ["simulate", "--stream"], { stdio: ["pipe", "pipe", "inherit"] });
  const pending: Pending[] = [];
  let stopped = false;

  function stop(error: Error) {
    if (stopped) return;
    stopped = true;
    child.kill();
    for (const request of pending.splice(0)) request.reject(error);
  }

  child.on("error", stop);
  child.stdin.on("error", stop);
  child.on("close", (code, signal) => {
    stop(new Error(`Rust simulator stopped (${signal ?? String(code)})`));
  });

  if (child.stdin instanceof Socket) child.stdin.unref();
  if (child.stdout instanceof Socket) child.stdout.unref();
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  lines.on("error", stop);
  lines.on("line", (line) => {
    const next = pending.shift();
    if (!next) {
      stop(new Error("Unexpected reply from the Rust simulator"));
      return;
    }
    next.resolve(line);
    if (pending.length === 0) child.unref();
  });

  function send(line: string) {
    return new Promise<string>((resolve, reject) => {
      child.ref();
      pending.push({ resolve, reject });
      child.stdin.write(line + "\n");
    });
  }

  return { send, running: () => !stopped };
}
