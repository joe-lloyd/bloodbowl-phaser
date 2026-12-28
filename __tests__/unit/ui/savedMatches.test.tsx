import { act } from "react";
import type { Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SCENARIOS } from "../../../src/data/scenarios";
import {
  describeMatchSave,
  type MatchSaveRepository,
  setMatchSaveRepository,
} from "../../../src/game/persistence/MatchSaveRepository";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { MatchSave } from "../../../src/headless/serialization";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { PlayHome } from "../../../src/ui/components/menu/PlayHome";
import { saveAt } from "../../utils/matchResume";
import { mountInto, unmountFrom } from "../../utils/reactMount";

const scenario = fixtureValue(SCENARIOS.find(({ id }) => id === "basic-scrimmage"));
const league = saveAt(new HeadlessGame({ scenario, seed: 5 }), 20);
const friendly = {
  ...saveAt(new HeadlessGame({ scenario, seed: 6 }), 10),
  computer: { computerTeamId: "computer", difficulty: "hard" },
};

class TwoMatches implements MatchSaveRepository {
  current: MatchSave | null = league;
  other: MatchSave | null = friendly;
  read = () => this.current;
  readOther = () => this.other;
  describe = () => (this.current ? describeMatchSave(this.current) : null);
  write(save: MatchSave) {
    this.current = save;
  }
  clear() {
    this.current = null;
  }
  switchToOther() {
    [this.current, this.other] = [this.other, this.current];
  }
  discardOther() {
    this.other = null;
  }
}

let container: HTMLDivElement;
let root: Root;
let matches: TwoMatches;

function Place() {
  return <output>{useLocation().pathname}</output>;
}

const cards = () => [...container.querySelectorAll("section")];
const press = (card: number, name: string) => {
  const button = [...fixtureValue(cards()[card]).querySelectorAll("button")].find(({ textContent }) => textContent === name);
  act(() => {
    fixtureValue(button).click();
  });
};

const settledCards = async () => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  return cards().length;
};

beforeEach(() => {
  matches = new TwoMatches();
  setMatchSaveRepository(matches);
  ({ container, root } = mountInto());
  act(() => {
    root.render(<MemoryRouter><PlayHome /><Place /></MemoryRouter>);
  });
});

afterEach(async () => {
  await unmountFrom(container, root);
  setMatchSaveRepository(null);
});

it("asks which of two matches to resume, and resumes the one the coach picks", async () => {
  await expect.poll(settledCards).toBe(2);
  expect(container.textContent).toContain("Resume which match?");
  expect(cards().map(({ textContent }) => textContent.includes("vs computer"))).toEqual([false, true]);
  press(1, "Resume →");
  await vi.waitFor(() => {
    expect(container.querySelector("output")?.textContent).toBe("/play/computer");
  });
  expect([matches.current, matches.other]).toEqual([friendly, league]);
});

it.each([
  { card: 0, left: [null, friendly] },
  { card: 1, left: [league, null] },
])("discards only card $card, and then asks nothing", async ({ card, left }) => {
  await expect.poll(settledCards).toBe(2);
  press(card, "Discard");
  press(card, "Confirm discard");
  await expect.poll(settledCards).toBe(1);
  expect(container.textContent).not.toContain("Resume which match?");
  expect([matches.current, matches.other]).toEqual(left);
});
