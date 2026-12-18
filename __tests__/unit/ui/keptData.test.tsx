import { act } from "react";
import { type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { KeptLoads, useKeptLoad } from "../../../src/ui/hooks/keptData";
import { errorText } from "../../../src/ui/errorText";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { mountInto, unmountFrom } from "../../utils/reactMount";

interface Pending {
  key: string;
  resolve: (names: string[]) => void;
  reject: (reason: Error) => void;
}

const account = { uid: "coach-a" };
let pending: Pending[] = [];
let container: HTMLDivElement;
let root: Root;

function newStore(): KeptLoads<string, string[]> {
  return new KeptLoads(
    (key: string) =>
      new Promise<string[]>((resolve, reject) => {
        pending.push({ key, resolve, reject });
      }),
    () => account.uid
  );
}

function Shown({ store, list }: { store: KeptLoads<string, string[]>; list: string }) {
  const { value, failure } = useKeptLoad(store, list);
  return (
    <p>
      {failure ? `failed: ${errorText(failure.reason)} | ` : ""}
      {value ? value.join(", ") : "loading"}
    </p>
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function show(store: KeptLoads<string, string[]>, copies = 1): Promise<void> {
  await act(async () => {
    root.render(
      <>
        {Array.from({ length: copies }, (_, copy) => (
          <Shown key={copy} store={store} list="leagues" />
        ))}
      </>
    );
    await Promise.resolve();
  });
}

async function leave(): Promise<void> {
  await act(async () => {
    root.render(<></>);
    await Promise.resolve();
  });
}

async function answer(index: number, names: string[]): Promise<void> {
  fixtureValue(pending[index]).resolve(names);
  await settle();
}

function lines(): string[] {
  return [...container.querySelectorAll("p")].map((line) => line.textContent);
}

beforeEach(() => {
  account.uid = "coach-a";
  pending = [];
  ({ container, root } = mountInto());
});

afterEach(async () => {
  await unmountFrom(container, root);
});

it("shows the last list at once on a return visit, asks once more, and swaps in the fresh list", async () => {
  const store = newStore();
  await show(store);
  expect(lines()).toEqual(["loading"]);
  await answer(0, ["Spring Cup"]);
  await leave();

  await show(store, 2);
  expect(lines()).toEqual(["Spring Cup", "Spring Cup"]);
  expect(pending.map(({ key }) => key)).toEqual(["leagues", "leagues"]);

  await answer(1, ["Spring Cup", "Autumn League"]);
  expect(lines()).toEqual(["Spring Cup, Autumn League", "Spring Cup, Autumn League"]);
});

it("keeps the last list when a refresh fails and says so", async () => {
  const store = newStore();
  await show(store);
  await answer(0, ["Spring Cup"]);
  await leave();
  await show(store);

  fixtureValue(pending[1]).reject(new Error("offline"));
  await settle();
  expect(lines()).toEqual(["failed: offline | Spring Cup"]);
});

it("does not bring back a deleted entry from a refresh that started before the delete", async () => {
  const store = newStore();
  await show(store);
  await answer(0, ["Spring Cup", "Old League"]);
  await leave();
  await show(store);

  await act(async () => {
    store.change("leagues", (names) => names.filter((name) => name !== "Old League"));
    await Promise.resolve();
  });
  await answer(1, ["Spring Cup", "Old League"]);
  expect(lines()).toEqual(["Spring Cup"]);
});

it("never shows one coach's list to the next coach who signs in", async () => {
  const store = newStore();
  await show(store);
  await answer(0, ["Private Cup"]);
  await leave();
  await show(store);
  await leave();

  account.uid = "coach-b";
  await answer(1, ["Private Cup", "Secret League"]);
  await show(store);
  expect(lines()).toEqual(["loading"]);
  expect(pending).toHaveLength(3);
});
