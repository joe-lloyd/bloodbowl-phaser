import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { candidateStore } from "../../training/server/candidates";
import { coverageReader } from "../../training/server/coverage";
import { trainingHandler } from "../../training/server/handler";
import type { Job } from "../../training/server/jobs";
import { type Processes, runStore } from "../../training/server/runs";
import { toolHandlers } from "../../training/server/tools";
import { trainingStore } from "../../training/server/training";

export const SAVED_AT = "2026-11-28T12:00:00.000Z";
export const HEAD = "c04753eabee6061565be4d7a4e54da60a6fc670a";

const now = () => new Date(SAVED_AT);

interface Launched {
  folder: string;
  job: Job;
}

function fakeProcesses() {
  const launched: Launched[] = [];
  const stopped: number[] = [];
  const running = new Set<number>();
  const processes: Processes = {
    launch: (folder, job) => {
      launched.push({ folder, job });
      const pid = 1000 + launched.length;
      running.add(pid);
      return pid;
    },
    alive: (pid) => running.has(pid),
    stop: (pid) => {
      stopped.push(pid);
    },
  };
  const finish = (pid: number) => running.delete(pid);
  return { processes, launched, stopped, finish };
}

export function server(
  dir = mkdtempSync(path.join(tmpdir(), "training-ground-")),
  fake = fakeProcesses()
) {
  const fleet = path.join(dir, "fleet", "fleet.sh");
  mkdirSync(path.join(dir, "fleet", "runs"), { recursive: true });
  const candidates = candidateStore({ dir, now });
  const runs = runStore({
    dir: path.join(dir, "runs"),
    data: dir,
    fleet,
    candidates,
    processes: fake.processes,
    now,
  });
  const coverage = coverageReader({
    fleetRuns: path.join(dir, "fleet", "runs"),
    runs: path.join(dir, "runs"),
    head: HEAD,
  });
  const daily: { busy: string | null } = { busy: null };
  const training = trainingStore({
    dir: path.join(dir, "training"),
    fleet,
    candidates,
    processes: fake.processes,
    busy: () => Promise.resolve(daily.busy),
    now,
  });
  const handlers = toolHandlers({ candidates, runs, training, coverage });
  const handle = trainingHandler({
    handlers,
    root: dir,
    hosts: new Set(["training.test"]),
  });
  const call = async (
    tool: string,
    body: unknown,
    headers: Record<string, string> = {}
  ) => {
    const response = await handle(
      new Request(`http://training.test/api/tools/${tool}`, {
        method: "POST",
        headers: { host: "training.test", ...headers },
        body: JSON.stringify(body),
      })
    );
    return {
      status: response.status,
      body: parseJson(await response.text(), z.unknown()),
    };
  };
  return { dir, handlers, handle, call, training, daily, fake, ...fake };
}

export function writeFiles(folder: string, files: Record<string, string>) {
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), text);
  }
}

interface Side {
  roster: string;
  ma: number;
  candidate: number;
  frozen: number;
}

export function teamGames(
  blocks: number,
  sides: readonly Side[],
  gameType = "sevens"
): string {
  const header =
    "game,block,policy,roster,points,game_type,mean_ma,mean_st,mean_av,dodge_share,big_guys,passer,stunty_share";
  const rows = Array.from({ length: blocks }, (_, b) =>
    sides.flatMap(({ roster, ma, candidate, frozen }) =>
      (["candidate", "frozen"] as const).map((policy) =>
        [
          `${roster}-${String(b)}`,
          `b${String(b)}`,
          policy,
          roster,
          policy === "candidate" ? candidate : frozen,
          gameType,
          ma,
          "3,9,0,0,0,0",
        ].join(",")
      )
    )
  );
  return [header, ...rows.flat()].join("\n");
}

export const flaggedLab = (gameType: string) =>
  teamGames(
    60,
    [
      { roster: "Dwarf", ma: 4, candidate: 0, frozen: 0.5 },
      { roster: "Halfling", ma: 7, candidate: 1, frozen: 0.5 },
    ],
    gameType
  );
