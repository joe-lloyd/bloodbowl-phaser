import { fork, type ChildProcess } from "node:child_process";
import type { BuildOptions } from "esbuild";

export const NODE_BUILD = {
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  logLevel: "error",
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
} as const satisfies BuildOptions;

export interface WorkerLaunch {
  entry: string;
  args: string[];
  execArgv?: readonly string[];
}

interface WorkerSpawn extends WorkerLaunch {
  count: number;
}

export type AttachWorker = (
  child: ChildProcess,
  finish: () => void,
  fail: (error: Error) => void
) => void;

function spawnWorker(
  spawn: WorkerSpawn,
  attach: AttachWorker,
  children: ChildProcess[]
): Promise<void> {
  return new Promise<void>((finish, fail) => {
    const child = fork(spawn.entry, spawn.args, {
      execArgv: [...(spawn.execArgv ?? process.execArgv)],
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    children.push(child);
    child.stderr?.on("data", (data: Buffer) => process.stderr.write(data));
    child.on("error", fail);
    attach(child, finish, fail);
  });
}

export async function forkWorkers(
  spawn: WorkerSpawn,
  attach: AttachWorker
): Promise<void> {
  const children: ChildProcess[] = [];
  try {
    await Promise.all(
      Array.from({ length: spawn.count }, () =>
        spawnWorker(spawn, attach, children)
      )
    );
  } finally {
    for (const child of children) child.kill();
  }
}
