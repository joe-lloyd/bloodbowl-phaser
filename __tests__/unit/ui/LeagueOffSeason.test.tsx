import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/firebase/config", () => ({
  isFirebaseConfigured: vi.fn(() => false),
  getDb: vi.fn(),
}));

import { LeagueOffSeason } from "../../../src/ui/components/competition/LeagueOffSeason";
import type { CompetitionDoc, LeagueDoc } from "../../../src/competition/types";
import { readLocalCompetitions } from "../../../src/competition/repository";
import { getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { ORGANIZER, finishedLeague, finishedOnlineLeague, seeded } from "../../utils/finishedLeague";
import { startOffSeason } from "../../../src/competition/leagueSeasons";

function Harness({ start, uid }: { start: LeagueDoc; uid?: string }) {
  const [league, setLeague] = useState<CompetitionDoc>(start);
  if (league.type !== "league") return null;
  return <LeagueOffSeason league={league} onChange={setLeague} uid={uid} />;
}

async function settle(): Promise<void> {
  for (let tick = 0; tick < 20; tick++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function buttons(container: HTMLElement, label: string): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>("button")].filter(
    (button) => button.textContent.trim() === label
  );
}

async function click(container: HTMLElement, label: string): Promise<void> {
  const button = fixtureValue(buttons(container, label)[0]);
  await act(async () => {
    button.click();
    await Promise.resolve();
  });
  await settle();
}

describe("a finished local league's off-season", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("walks the organizer from the last result to season 2", async () => {
    const { league, anvils, tusks } = await finishedLeague();
    for (const team of [anvils, tusks]) {
      const stored = fixtureValue(getTeamById(team.id));
      stored.treasury = 200_000;
      await saveTeam(stored);
    }
    act(() => {
      root.render(
        <MemoryRouter initialEntries={[`/leagues/${league.id}`]}>
          <Routes>
            <Route path="/leagues/:id" element={<Harness start={league} />} />
          </Routes>
        </MemoryRouter>
      );
    });

    await click(container, "Start the off-season");
    expect(buttons(container, "Redraft")).toHaveLength(2);
    expect(fixtureValue(buttons(container, "Start season 2")[0]).disabled).toBe(true);

    await act(async () => {
      fixtureValue(buttons(container, "Redraft")[1]).click();
      await Promise.resolve();
    });
    await settle();
    expect(container.textContent).toContain("Redraft Gutrot Tusks");
    await click(container, "Redraft");
    expect(container.textContent).toContain("Redraft Altdorf Anvils");
    expect(container.textContent).toContain("Budget 780k");
    const kept = container.querySelectorAll<HTMLInputElement>("input[type=checkbox]:checked").length;
    expect(kept).toBe(fixtureValue(getTeamById(anvils.id)).players.length);
    await click(container, "Confirm the redraft");
    expect(buttons(container, "Redraft")).toHaveLength(1);

    await click(container, "Redraft");
    await click(container, "Confirm the redraft");
    expect(buttons(container, "Redraft")).toHaveLength(0);

    await click(container, "Start season 2");
    const seasons = readLocalCompetitions().filter(
      (competition): competition is LeagueDoc => competition.type === "league"
    );
    expect(seasons.map((each) => [each.name, each.season ?? 1, each.status])).toEqual(
      expect.arrayContaining([
        ["Reikland League", 1, "complete"],
        ["Reikland League, season 2", 2, "active"],
      ])
    );
  });

  function show(start: LeagueDoc, uid: string) {
    act(() => {
      root.render(
        <MemoryRouter initialEntries={[`/leagues/${start.id}`]}>
          <Routes>
            <Route path="/leagues/:id" element={<Harness start={start} uid={uid} />} />
          </Routes>
        </MemoryRouter>
      );
    });
  }

  it("shows a coach only their own team's Redraft in an online league", async () => {
    const { league } = await finishedOnlineLeague();
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });
    show(started, "amy-uid");

    expect(container.textContent).toContain("Coaches redraft by");
    expect(buttons(container, "Redraft")).toHaveLength(1);
    expect(buttons(container, "Drop")).toHaveLength(0);
    expect(buttons(container, "Start season 2")).toHaveLength(0);
  });

  it("lets the organizer drop a late team or give three more days after the deadline", async () => {
    const { league } = await finishedOnlineLeague();
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });
    show({ ...started, offSeason: { ...fixtureValue(started.offSeason), deadline: 1 } }, ORGANIZER);

    expect(container.textContent).toContain("The redraft deadline has passed.");
    expect(buttons(container, "Drop")).toHaveLength(3);
    await click(container, "Give 3 more days");
    expect(buttons(container, "Drop")).toHaveLength(0);
    expect(container.textContent).toContain("Coaches redraft by");
  });
});
