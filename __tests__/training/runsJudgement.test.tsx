import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set("host", "training.test");
    return handle(
      new Request(new URL(url, "http://training.test"), { ...init, headers })
    );
  });
  location.hash = "#runs";
  act(() => {
    root.render(<TrainingApp />);
  });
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
