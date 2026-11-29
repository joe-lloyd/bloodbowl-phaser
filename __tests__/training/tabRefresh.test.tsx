import { utimesSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TALLIES } from "../../src/simulation/telemetry";
import { TrainingApp } from "../../training/app/TrainingApp";
import { server, writeFiles } from "./trainingServer";

const SUMMARY = JSON.stringify({
  comparisons: { overall: { games: 8, points: 0.5625, ci: [0.5, 0.625] } },
  rosters: [{ roster: "Halfling", games_per_policy: 4, points_delta: 0.25 }],
});
const TEAM_GAMES = [
  "game,block,policy,roster,points",
  "g1,b1,candidate,Halfling,1",
  "g2,b1,frozen,Halfling,0.75",
].join("\n");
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
    "report/summary.json": SUMMARY,
    "report/team-games.csv": TEAM_GAMES,
    exit: "0\n",
  });
  finish(1001);
  openApp(handle);
  await vi.waitFor(() => {
    expect(judgementLine()).toBe(
      "Incomplete across game types, pooled +12.5 (+0.0 to +25.0)."
    );
  });

  act(() => {
    tab("Candidates").click();
  });
  await call("save_candidate", WEIGHTS(70));
  act(() => {
    tab("Runs").click();
  });

  await vi.waitFor(() => {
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
  await vi.waitFor(() => {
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
  await vi.waitFor(() => {
    expect(candidateField().options).toHaveLength(1);
  });
  act(() => {
    const start = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Start"
    );
    start?.click();
  });

  await vi.waitFor(async () => {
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
  await vi.waitFor(() => {
    expect(coverageLine()).toBe("2 matches from fleet/cov.");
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

  await vi.waitFor(() => {
    expect(coverageLine()).toBe("8 matches from run/coverage-20261128-120000.");
  });
});
