import { holdTeamSave } from "../../../src/ui/hooks/teamSaveLock";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { act } from "react";
import { type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fullDisk } from "../../utils/fullDisk";
import { mountInto, unmountFrom } from "../../utils/reactMount";
import { TeamBuilder } from "../../../src/ui/components/pages/TeamBuilder";
import {
  loadTeams,
  getTeamById,
  saveTeams,
  setTeamRepository,
} from "../../../src/game/managers/TeamManager";
import { type Team } from "../../../src/types/Team";
import { TeamBuilder as TeamTestBuilder } from "../../utils/test-builders";
import { queueExpensiveMistakes } from "../../../src/game/rules/expensiveMistakes";
import { PlayerPage } from "../../../src/ui/components/pages/PlayerPage";

const CLOCK_WHOSE_D6_IS_ONE = 7;
const CLOCK_WHOSE_D6_IS_SIX = 4;

function PlayerRouteProbe() {
  const { playerId } = useParams();
  return <div data-testid="player-page">{playerId}</div>;
}

const ignoreAccept = () => undefined;

function stubConfirm(answer: boolean): void {
  vi.stubGlobal("confirm", () => answer);
}

function recordAlerts(): string[] {
  const messages: string[] = [];
  vi.stubGlobal("alert", (message: string) => {
    messages.push(message);
  });
  return messages;
}

function writeResult(failing: boolean): Promise<void> {
  return failing
    ? Promise.reject(new Error("Cloud offline"))
    : Promise.resolve();
}

function labelOf(button: HTMLButtonElement): string {
  return button.textContent ?? "";
}

function isEnabledHire(button: HTMLButtonElement): boolean {
  return button.textContent === "HIRE" && !button.disabled;
}

function expectNoPlayerNumberNine(teamId: string): void {
  const stored = fixtureValue(loadTeams().find((t) => t.id === teamId));
  expect(stored.players.some((p) => p.number === 9)).toBe(false);
}

function clickMatching(selector: string, text?: string): void {
  const target = [...document.querySelectorAll(selector)].find(
    (el) => text === undefined || el.textContent === text
  );
  act(() => {
    fixtureValue(target).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("post-match team management", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    ({ container, root } = mountInto());
  });

  afterEach(async () => {
    setTeamRepository(null);
    await unmountFrom(container, root);
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });

  async function renderPostMatch(treasury = 150_000, nextTeam = false) {
    const team = new TeamTestBuilder()
      .withId("post-match")
      .withName("Post-match Humans")
      .withPlayers(7)
      .withTreasury(treasury)
      .withStats(1, 0, 0)
      .build();
    team.advancementMode = "advanced-league";
    queueExpensiveMistakes(team, "league:f1");
    const next = new TeamTestBuilder()
      .withId("post-match-next")
      .withName("Next coach's team")
      .withPlayers(7)
      .withTreasury(30_000)
      .withStats(1, 0, 0)
      .build();
    next.advancementMode = "advanced-league";
    saveTeams(nextTeam ? [team, next] : [team]);
    await act(async () => {
      root.render(
        <MemoryRouter
          initialEntries={[
            "/build-team/post-match?postMatch=1&returnTo=%2Fleagues%2Fseason-1&winnings-post-match=60000" +
              (nextTeam
                ? "&nextTeam=post-match-next&winnings-post-match-next=50000"
                : ""),
          ]}
        >
          <Routes>
            <Route path="/build-team/:teamId" element={<TeamBuilder />} />
            <Route
              path="/build-team/:teamId/player/:playerId"
              element={<PlayerPage />}
            />
            <Route path="/leagues/:id" element={<p>The league page</p>} />
          </Routes>
        </MemoryRouter>
      );
    });
    return team;
  }

  async function click(label: RegExp) {
    const button = [...container.querySelectorAll("button")].find((b) =>
      label.test(b.textContent ?? "")
    );
    await act(async () => {
      fixtureValue(button).click();
    });
  }

  it("shows winnings, keeps purchases on the team, and skips the roll after spending", async () => {
    const team = await renderPostMatch();
    expect(container.textContent).toContain("Post-match team management");
    expect(container.textContent).toContain("60,000 gp");
    clickMatching('[role="tab"]', "Staff");
    const staff = fixtureValue([...container.querySelectorAll("section")].find((s) =>
      s.textContent?.includes("Sideline staff")
    ));
    const counter = (label: string) =>
      fixtureValue(
        [...staff.querySelectorAll("div.flex-col")].find((d) =>
          d.textContent?.includes(label)
        )
      );
    expect(counter("Re-Rolls").querySelector("button")).toBeNull();
    expect(counter("Dedicated Fans").querySelector("button")).toBeNull();
    for (let coach = 0; coach < 3; coach++) {
      await act(async () => {
        fixtureValue(counter("Asst. Coaches").querySelector("button")).click();
      });
    }
    await click(/Finish post-match/);
    expect(container.textContent).toBe("The league page");
    expect(getTeamById(team.id)).toMatchObject({
      treasury: 90_000,
      coaches: 3,
      pendingDevelopment: [],
    });
  });

  it("opens no player while a development save is pending", async () => {
    await renderPostMatch();
    const row = fixtureValue(
      container.querySelector(':scope [data-testid="roster-row-1"] td:nth-child(3)')
    );
    const openPlayer = () =>
      act(async () => {
        row.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();
      });
    let accept: () => void = ignoreAccept;
    const pending = new Promise<void>((resolve) => {
      accept = resolve;
    });
    let held = Promise.resolve();
    await act(async () => {
      held = holdTeamSave(() => pending);
      await Promise.resolve();
    });
    await openPlayer();
    expect(container.textContent).toContain("Post-match team management");
    await act(async () => {
      accept();
      await held;
    });
    await openPlayer();
    expect(container.textContent).not.toContain("Post-match team management");
  });

  it("rolls once when finishing above the threshold and shows the result before returning", async () => {
    const team = await renderPostMatch();
    expect(
      container.querySelector('[data-testid="expensive-mistakes"]')
    ).toBeNull();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CLOCK_WHOSE_D6_IS_ONE);
    await click(/Finish post-match/);
    expect(container.textContent).toContain("Rolled 1");
    expect(getTeamById(team.id)).toMatchObject({
      treasury: 140_000,
      pendingDevelopment: [],
    });
    await click(/Back to the league/);
    expect(container.textContent).toBe("The league page");
    expect(getTeamById(team.id)?.treasury).toBe(140_000);
  });

  it("keeps the post-match destination when visiting a player", async () => {
    await renderPostMatch(30_000);
    const cell = container.querySelectorAll(
      ':scope [data-testid="roster-row-1"] td'
    )[2];
    await act(async () =>
      fixtureValue(cell).dispatchEvent(new MouseEvent("click", { bubbles: true }))
    );
    expect(container.textContent).toContain("Starting skills");
    clickMatching('[role="tab"]', "Career");
    expect(container.textContent).toContain("SPP & career statistics");
    await click(/Back to Manage Team/);
    expect(container.textContent).toContain("Post-match team management");
    await click(/Finish post-match/);
    expect(container.textContent).toBe("The league page");
  });

  it("manages both human teams before returning to the league", async () => {
    await renderPostMatch(30_000, true);
    await click(/Finish post-match/);
    clickMatching('[role="tab"]', "Details");
    expect(
      container
        .querySelector('[data-testid="team-name"]')
        ?.getAttribute("value")
    ).toBe("Next coach's team");
    expect(container.textContent).toContain("50,000 gp");
    await click(/Finish post-match/);
    expect(container.textContent).toBe("The league page");
    expect(getTeamById("post-match-next")?.treasury).toBe(30_000);
  });

  it("waits for the cloud to acknowledge a finish instead of trusting its cache", async () => {
    await renderPostMatch(30_000);
    let cache = loadTeams();
    let acknowledge!: () => void;
    const written = new Promise<void>((resolve) => {
      acknowledge = resolve;
    });
    setTeamRepository({
      loadTeams: () => cache,
      saveTeams: (teams) => {
        cache = teams;
        return written;
      },
      deleteTeam: () => {},
    });
    await click(/Finish post-match/);
    expect(container.textContent).toContain("Post-match team management");
    expect(
      [...container.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
        labelOf(b).includes("Saving")
      )?.disabled
    ).toBe(true);
    await act(async () => {
      acknowledge();
    });
    expect(container.textContent).toBe("The league page");
  });

  it("retries a rejected finish without rolling Expensive Mistakes again", async () => {
    await renderPostMatch();
    let cache = loadTeams();
    let fail = true;
    setTeamRepository({
      loadTeams: () => cache,
      saveTeams: (teams) => {
        cache = teams;
        return writeResult(fail);
      },
      deleteTeam: () => {},
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CLOCK_WHOSE_D6_IS_ONE);
    await click(/Finish post-match/);
    expect(container.textContent).toContain("Cloud offline");
    expect(container.textContent).toContain("Rolled 1");
    fail = false;
    vi.setSystemTime(CLOCK_WHOSE_D6_IS_SIX);
    await click(/Retry saving team/);
    expect(container.textContent).toBe("The league page");
    expect(getTeamById("post-match")).toMatchObject({
      treasury: 140_000,
      pendingDevelopment: [],
    });
  });
});

describe("TeamBuilder opening a player", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    const dialog = HTMLDialogElement.prototype;
    if (typeof dialog.showModal === "function") return;
    dialog.showModal = vi.fn<() => void>();
    dialog.close = vi.fn<() => void>();
    return () => {
      Reflect.deleteProperty(dialog, "showModal");
      Reflect.deleteProperty(dialog, "close");
    };
  });

  beforeEach(() => {
    localStorage.clear();
    ({ container, root } = mountInto());
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    setTeamRepository(null);
    await unmountFrom(container, root);
  });

  async function renderRoutes(path: string) {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/build-team/:teamId" element={<TeamBuilder />} />
            <Route
              path="/build-team/:teamId/player/:playerId"
              element={<PlayerRouteProbe />}
            />
          </Routes>
        </MemoryRouter>
      );
    });
  }

  async function renderSavedTeam() {
    const team = new TeamTestBuilder()
      .withId("open-player-team")
      .withPlayers(3)
      .build();
    saveTeams([team]);
    await renderRoutes(`/build-team/${team.id}`);
    return team;
  }

  async function clickRow(slot: number) {
    const cell = container.querySelectorAll(
      `[data-testid="roster-row-${String(slot)}"] td`
    )[2];
    await act(async () => {
      fixtureValue(cell).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }

  function moveSlot(from: number, to: number) {
    const step = to > from ? 1 : -1;
    for (let slot = from; slot !== to; slot += step) {
      const grip = fixtureValue(container.querySelector(
        `[data-testid="roster-row-${String(slot)}"] [data-testid="drag-handle"]`
      ));
      act(() => {
        grip.dispatchEvent(new KeyboardEvent("keydown", { key: step > 0 ? "ArrowDown" : "ArrowUp", bubbles: true }));
      });
    }
  }

  it("fires a player from the row menu and brings them back with Undo", async () => {
    const team = await renderSavedTeam();
    const player = fixtureValue(team.players.find((p) => p.number === 2));
    clickMatching('[data-testid="roster-row-2"] [data-testid="player-menu"]');
    clickMatching('[data-testid="fire-player"]');
    clickMatching('[data-testid="confirm-fire"]');
    expect(container.querySelector('[data-testid="roster-row-2"]')?.textContent).toContain("Empty slot");
    expect(document.querySelector('[data-testid="fire-undo"]')?.textContent).toContain(`Fired ${player.playerName}`);
    clickMatching('[data-testid="fire-undo"] button', "Undo");
    const restored = container.querySelector(':scope [data-testid="roster-row-2"] [data-testid="player-menu"]');
    expect(restored?.getAttribute("aria-label")).toBe("More for #2 Lineman");
    expect(document.querySelector('[data-testid="fire-undo"]')).toBeNull();
  });

  it("drops Undo once the coach changes the team after a fire", async () => {
    await renderSavedTeam();
    const clickOn = (selector: string) => {
      act(() => {
        fixtureValue(document.querySelector(selector)).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    };
    clickOn('[data-testid="roster-row-1"] [data-testid="player-menu"]');
    clickOn('[data-testid="fire-player"]');
    clickOn('[data-testid="confirm-fire"]');
    expect(document.querySelector('[data-testid="fire-undo"]')).not.toBeNull();
    moveSlot(2, 1);
    expect(document.querySelector('[data-testid="fire-undo"]')).toBeNull();
  });

  it("opens a player of an unchanged saved team without asking", async () => {
    const team = await renderSavedTeam();
    await clickRow(1);
    expect(
      container.querySelector('[data-testid="player-page"]')?.textContent
    ).toBe(fixtureValue(team.players.find((p) => p.number === 1)).id);
  });

  it("saves unsaved edits before opening the player when the coach agrees", async () => {
    const team = await renderSavedTeam();
    const moved = fixtureValue(team.players.find((p) => p.number === 1));
    moveSlot(1, 9);
    stubConfirm(true);
    await clickRow(9);
    expect(
      container.querySelector('[data-testid="player-page"]')?.textContent
    ).toBe(moved.id);
    const stored = fixtureValue(loadTeams().find((t) => t.id === team.id));
    expect(stored.players.find((p) => p.id === moved.id)?.number).toBe(9);
  });

  it("stays on the team and says so when the save does not stick", async () => {
    const team = await renderSavedTeam();
    moveSlot(1, 9);
    stubConfirm(true);
    const alerts = recordAlerts();
    fullDisk();
    await clickRow(9);
    expect(alerts).toEqual([expect.stringContaining("was not opened")]);
    expect(container.querySelector('[data-testid="player-page"]')).toBeNull();
    expect(
      container.querySelector('[data-testid="roster-row-9"]')?.textContent
    ).not.toContain("Empty slot");
    vi.unstubAllGlobals();
    expectNoPlayerNumberNine(team.id);
  });

  it("stays on the team with edits intact when the coach declines to save", async () => {
    const team = await renderSavedTeam();
    moveSlot(1, 9);
    stubConfirm(false);
    await clickRow(9);
    expect(container.querySelector('[data-testid="player-page"]')).toBeNull();
    expect(
      container.querySelector('[data-testid="roster-row-9"]')?.textContent
    ).not.toContain("Empty slot");
    expectNoPlayerNumberNine(team.id);
  });

  it("saves edits first even when the repository hands out its cached team (signed in)", async () => {
    const team = new TeamTestBuilder()
      .withId("cloud-team")
      .withPlayers(3)
      .withTreasury(1_000_000)
      .build();
    const cache: Team[] = [team];
    const saves: Team[][] = [];
    setTeamRepository({
      loadTeams: () => [...cache],
      saveTeams: (teams) => {
        saves.push(teams);
        cache.splice(0, cache.length, ...teams);
      },
      deleteTeam: () => {},
    });
    await renderRoutes(`/build-team/${team.id}`);

    clickMatching('[role="tab"]', "Hire");
    const hire = fixtureValue([...container.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      isEnabledHire(button)
    ));
    act(() => {
      hire.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    clickMatching('[role="tab"]', "Players");
    expect(
      container.querySelector('[data-testid="roster-row-4"]')?.textContent
    ).not.toContain("Empty slot");
    stubConfirm(true);
    await clickRow(4);
    expect(saves).toHaveLength(1);
    expect(container.querySelector('[data-testid="player-page"]')).not.toBeNull();
  });

  const modeButtons = () =>
    [...container.querySelectorAll<HTMLButtonElement>(
        ':scope [aria-label="Advancement Mode"] button'
      )];

  it("leaves a chosen mode changeable when the save before opening fails", async () => {
    const team = new TeamTestBuilder()
      .withId("mode-team")
      .withPlayers(3)
      .build();
    team.advancementMode = "advanced-league";
    delete team.advancementModeLocked;
    saveTeams([team]);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/build-team/${team.id}`]}>
          <Routes>
            <Route path="/build-team/:teamId" element={<TeamBuilder />} />
          </Routes>
        </MemoryRouter>
      );
    });
    clickMatching('[role="tab"]', "Details");
    expect(modeButtons().length).toBeGreaterThan(0);
    expect(modeButtons().every((button) => !button.disabled)).toBe(true);

    clickMatching('[role="tab"]', "Players");
    moveSlot(1, 9);
    stubConfirm(true);
    const alerts = recordAlerts();
    fullDisk();
    await clickRow(9);
    expect(alerts).toHaveLength(1);

    moveSlot(2, 8);
    clickMatching('[role="tab"]', "Details");
    expect(modeButtons().length).toBeGreaterThan(0);
    expect(modeButtons().every((button) => !button.disabled)).toBe(true);
  });
});
