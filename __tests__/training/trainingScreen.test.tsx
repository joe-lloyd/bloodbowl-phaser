import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrainingApp } from "../../training/app/TrainingApp";
import { keptRound } from "./loopFixtures";
import { server } from "./trainingServer";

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

function openTraining(handle: (request: Request) => Promise<Response>) {
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set("host", "training.test");
    return handle(
      new Request(new URL(url, "http://training.test"), { ...init, headers })
    );
  });
  location.hash = "#training";
  act(() => {
    root.render(<TrainingApp />);
  });
}

function section(title: string): HTMLElement {
  const found = [...container.querySelectorAll("section")].find((s) =>
    s.textContent.startsWith(title)
  );
  if (!found) throw new TypeError(`No ${title} section`);
  return found;
}

const sectionText = (title: string) => section(title).textContent;

function button(title: string, label: string): HTMLButtonElement {
  const found = [...section(title).querySelectorAll("button")].find(
    (b) => b.textContent === label
  );
  if (!found) throw new TypeError(`No ${label} button`);
  return found;
}

function field(label: string): HTMLInputElement | HTMLSelectElement {
  const found = [...section("Training loop").querySelectorAll("label")]
    .find((l) => l.querySelector("span")?.textContent === label)
    ?.querySelector("input, select");
  if (
    !(found instanceof HTMLInputElement || found instanceof HTMLSelectElement)
  )
    throw new TypeError(`No ${label} field`);
  return found;
}

function type(label: string, value: string) {
  const input = field(label);
  const prototype =
    input instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLSelectElement.prototype;
  act(() => {
    Reflect.set(prototype, "value", value, input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const tab = (name: string) => {
  const found = [...container.querySelectorAll('[role="tab"]')].find(
    (b) => b.textContent === name
  );
  if (!(found instanceof HTMLElement)) throw new TypeError(`No ${name} tab`);
  act(() => {
    found.click();
  });
};

it("starts the loop from the Training screen and writes a kept candidate's pull request", async () => {
  const run = server();
  openTraining(run.handle);
  await vi.waitFor(() => {
    expect(sectionText("Training loop")).toContain("Idle");
  });

  type("Game type", "street-bowl");
  type("Rounds", "1");
  type("Games a round", "200");
  act(() => {
    button("Training loop", "Start").click();
  });

  await vi.waitFor(() => {
    expect(sectionText("Training loop")).toBe(
      "Training loopRunningStreet Bowl · 1 round · 200 games a round · started 2026-11-28 12:00Stop the loop"
    );
  });
  await keptRound(run);
  tab("Runs");
  tab("Training");

  await vi.waitFor(() => {
    expect(sectionText("Rounds")).toContain("Round 1 · Street BowlKept");
  });
  expect(sectionText("Training loop")).toContain("Played 1 of 1 rounds.");
  act(() => {
    button("Kept candidates", "Write pull request").click();
  });
  await vi.waitFor(() => {
    const text =
      section("Kept candidates").querySelector("textarea")?.value ?? "";
    expect(text.split("\n", 1)[0]).toBe(
      "feat(coach): tune Street Bowl weights from training loop round 1"
    );
  });
});
