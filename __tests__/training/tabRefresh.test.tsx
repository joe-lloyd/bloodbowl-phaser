import { utimesSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TALLIES } from "../../src/simulation/telemetry";
import { TrainingApp } from "../../training/app/TrainingApp";
import { flaggedLab, server, teamGames, writeFiles } from "./trainingServer";

const TEAM_GAMES = teamGames(1, [
  { roster: "Halfling", ma: 5, candidate: 1, frozen: 0.75 },
]);
const WEIGHTS = (casualtyHit: number) => ({
  name: "Braver Halflings",
  note: "",
  layers: { weights: { casualtyHit } },
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
});

const SCORER_WAIT_MS = 10_000;

const eventually = <T,>(
  check: () => T | Promise<T>,
  timeout = SCORER_WAIT_MS
) => vi.waitFor(check, { timeout });

const judgementLine = () =>
  [...container.querySelectorAll("p")]
    .map((p) => p.textContent)
    .find((text) => text.includes("across game types")) ?? null;

function openApp(handle: (request: Request) => Promise<Response>) {
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set("host", "training.test");
    return handle(
      new Request(new URL(url, "http://training.test"), { ...init, headers })
    );
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  location.hash = "#runs";
  act(() => {
    root.render(<TrainingApp />);
  });
}

function candidateField() {
  const section = [...container.querySelectorAll("section")].find((found) =>
    found.textContent.startsWith("Start a run")
  );
  const field = [...(section?.querySelectorAll("label") ?? [])].find(
    (label) => label.querySelector("span")?.textContent === "Candidate"
  );
  const select = field?.querySelector("select");
  if (!select) throw new TypeError("No Candidate field");
  return select;
}

const tab = (name: string) => {
  const found = [...container.querySelectorAll('[role="tab"]')].find(
    (button) => button.textContent === name
  );
  if (!(found instanceof HTMLElement)) throw new TypeError(`No ${name} tab`);
  return found;
};

it("judges the saved weights again when Runs is shown after a save under the same name", async () => {
  const { call, handle, first, finish } = await finishedPilot();
  writeFiles(first, {
    "report/team-games.csv": TEAM_GAMES,
    exit: "0\n",
  });
  finish(1001);
  openApp(handle);
  await eventually(() => {
    expect(judgementLine()).toBe(
      "Incomplete across game types, pooled +12.5 (+12.5 to +12.5)."
    );
  });

  act(() => {
    tab("Candidates").click();
  });
  await call("save_candidate", WEIGHTS(70));
  act(() => {
    tab("Runs").click();
  });

  await eventually(() => {
    expect(judgementLine()).toBe("Incomplete across game types.");
  });
});

async function finishedPilot() {
  const run = server();
  await run.call("save_candidate", WEIGHTS(60));
  await run.call("start_run", {
    kind: "pilot",
    candidate: "braver-halflings",
    gameType: "sevens",
  });
  const first = run.launched[0]?.folder;
  if (first === undefined) throw new Error("Nothing was launched");
  return { ...run, first };
}

it("starts the first saved candidate when the one picked was deleted on Candidates", async () => {
  const { call, handle } = server();
  await call("save_candidate", WEIGHTS(60));
  await call("save_candidate", { ...WEIGHTS(70), name: "Harder knockdowns" });
  openApp(handle);
  await eventually(() => {
    expect(candidateField().options).toHaveLength(2);
  });
  act(() => {
    const select = candidateField();
    select.value = "braver-halflings";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });

  act(() => {
    tab("Candidates").click();
  });
  await call("delete_candidate", { id: "braver-halflings" });
  act(() => {
    tab("Runs").click();
  });
  await eventually(() => {
    expect(candidateField().options).toHaveLength(1);
  });
  act(() => {
    const start = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Start"
    );
    start?.click();
  });

  await eventually(async () => {
    const listed = await call("list_runs", {});
    expect(listed.body).toMatchObject({
      runs: [{ request: { kind: "pilot", candidate: "harder-knockdowns" } }],
    });
  });
});

const coverageFile = (matches: number) =>
  JSON.stringify({
    format: "bb7-coverage",
    gameTypes: {
      sevens: {
        seeds: Array.from({ length: matches }, (_, seed) => seed),
        rosters: {
          Goblin: {
            matches,
            completed: matches,
            usage: {
              tallies: Object.fromEntries(TALLIES.map((tally) => [tally, 0])),
              offered: {},
              chosen: {},
              skills: {},
              rerolls: {},
            },
            held: {},
          },
        },
      },
    },
  });

const coverageLine = () =>
  [...container.querySelectorAll("p")]
    .map((p) => p.textContent)
    .find((text) => text.includes(" matches from ")) ?? null;

it("shows a coverage run that finished while the app was open as the newest source", async () => {
  const { call, handle, dir, launched, finish } = server();
  const fleetReport = path.join(dir, "fleet", "runs", "cov");
  writeFiles(fleetReport, { "merged.json": coverageFile(2) });
  const written = new Date("2026-11-29T07:48:00.000Z");
  utimesSync(path.join(fleetReport, "merged.json"), written, written);
  openApp(handle);
  await eventually(() => {
    expect(coverageLine()).toBe(
      "2 matches from cov, played 2026-11-29 on an unknown commit."
    );
  });

  await call("start_run", { kind: "coverage", gameType: "sevens", games: 8 });
  writeFiles(launched[0]?.folder ?? "", {
    "coverage.json": coverageFile(8),
    exit: "0\n",
  });
  finish(1001);
  act(() => {
    tab("Coverage").click();
  });

  await eventually(() => {
    expect(coverageLine()).toMatch(
      /^8 matches from coverage-20261128-120000, played \d{4}-\d{2}-\d{2} on an unknown commit\.$/
    );
  });
});

it("offers the replication again when a study of it was cancelled", async () => {
  const { call, handle, launched, finish } = server();
  await call("save_candidate", WEIGHTS(60));
  const gameTypes = ["sevens", "street-bowl", "gutter-bowl", "beach-bowl"];
  for (const gameType of gameTypes)
    await call("start_run", {
      kind: "pilot",
      candidate: "braver-halflings",
      gameType,
    });
  for (const gameType of gameTypes)
    await call("start_run", {
      kind: "study",
      candidate: "braver-halflings",
      gameType,
      rosters: ["Dwarf"],
      replicates: "mean_ma:low",
    });
  for (const [i, gameType] of gameTypes.entries()) {
    writeFiles(launched[i]?.folder ?? "", {
      "report/team-games.csv": flaggedLab(gameType),
      exit: "0\n",
    });
    finish(1001 + i);
  }
  for (const i of [0, 1, 2]) {
    writeFiles(launched[4 + i]?.folder ?? "", {
      "report/team-games.csv": flaggedLab(gameTypes[i] ?? ""),
      exit: "0\n",
    });
    finish(1005 + i);
  }
  const cancelled = await call("cancel_run", { id: "study-20261128-120000-4" });
  expect(cancelled.body).toMatchObject({ state: "cancelled" });
  finish(1008);

  openApp(handle);
  act(() => {
    tab("Runs").click();
  });
  const sevensStudy = () =>
    [...container.querySelectorAll("button")].find((button) =>
      button.textContent.startsWith("Study · Braver Halflings · Sevens")
    );
  await eventually(() => {
    expect(sevensStudy()).toBeDefined();
  });
  act(() => {
    sevensStudy()?.click();
  });
  await eventually(() => {
    expect(container.textContent).toContain("Replication stopped");
  }, 15_000);
  expect(container.textContent).not.toContain("Replication running");
  expect(judgementLine()).toBe(
    "Replicate across game types, pooled +0.0 (+0.0 to +0.0)."
  );
  const retry = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Replicate Mean MA under 5.5"
  );
  expect(retry?.disabled).toBe(false);
}, 30_000);
