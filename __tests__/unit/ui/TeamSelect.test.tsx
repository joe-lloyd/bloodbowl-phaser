import { fixtureValue } from "../../../src/testing/fixtureValue";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TeamSelect } from "../../../src/ui/components/pages/TeamSelect";
import { saveTeams } from "../../../src/game/managers/TeamManager";
import { RosterName, type Team } from "../../../src/types/Team";
import { TeamBuilder as TeamTestBuilder } from "../../utils/test-builders";
import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../../src/competition/computerTeamTemplates";

function typeInto(input: HTMLInputElement, value: string) {
  const nativeSetter = fixtureValue(fixtureValue(Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )).set);
  nativeSetter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function slotButton(scope: Element, role: string): HTMLButtonElement {
  return fixtureValue(
    [...scope.querySelectorAll("button")].find((button) =>
      (button.getAttribute("aria-label") ?? "").startsWith(`${role}:`)
    )
  );
}

function openSlot(scope: Element, role: string): Element {
  act(() => {
    slotButton(scope, role).click();
  });
  return fixtureValue(scope.querySelector(':scope [role="dialog"]'));
}

describe("TeamSelect filtering", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("narrows each column independently by team name or roster name", async () => {
    const orcs = new TeamTestBuilder()
      .withId("team-orcs")
      .withName("Green Bay Orcs")
      .withRosterName(RosterName.ORC)
      .withPlayers(11)
      .build();
    const humans = new TeamTestBuilder()
      .withId("team-humans")
      .withName("River Vale Humans")
      .withRosterName(RosterName.HUMAN)
      .withPlayers(11)
      .build();
    saveTeams([orcs, humans]);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <TeamSelect />
        </MemoryRouter>
      );
    });

    const home = openSlot(container, "Home");
    expect(home.getAttribute("data-testid")).toBe("team-column-1");
    await act(async () => {
      typeInto(
        fixtureValue(home.querySelector<HTMLInputElement>('input[aria-label="Filter Player 1 teams"]')),
        "orc"
      );
    });
    expect(home.textContent).toContain("Green Bay Orcs");
    expect(home.textContent).not.toContain("River Vale Humans");

    act(() => {
      buttonIn(home, "Close").click();
    });
    const away = openSlot(container, "Away");
    expect(away.getAttribute("data-testid")).toBe("team-column-2");
    expect(away.textContent).toContain("Green Bay Orcs");
    expect(away.textContent).toContain("River Vale Humans");
    await act(async () => {
      typeInto(
        fixtureValue(away.querySelector<HTMLInputElement>('input[aria-label="Filter Player 2 teams"]')),
        "human"
      );
    });
    expect(away.textContent).toContain("River Vale Humans");
    expect(away.textContent).not.toContain("Green Bay Orcs");
  });

  it("matches on roster name alone, even when the query isn't in the team name", async () => {
    const dwarfs = new TeamTestBuilder()
      .withId("team-dwarfs")
      .withName("Thunderfoot Warband")
      .withRosterName(RosterName.DWARF)
      .withPlayers(11)
      .build();
    const humans = new TeamTestBuilder()
      .withId("team-humans-2")
      .withName("River Vale Humans")
      .withRosterName(RosterName.HUMAN)
      .withPlayers(11)
      .build();
    saveTeams([dwarfs, humans]);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <TeamSelect />
        </MemoryRouter>
      );
    });

    const home = openSlot(container, "Home");
    await act(async () => {
      typeInto(
        fixtureValue(home.querySelector<HTMLInputElement>('input[aria-label="Filter Player 1 teams"]')),
        "dwarf"
      );
    });

    expect(home.textContent).toContain("Thunderfoot Warband");
    expect(home.textContent).not.toContain("River Vale Humans");
  });
});

describe("TeamSelect match look", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("has no match style picker: every match is played in the Blood Bowl stadium", async () => {
    saveTeams([
      new TeamTestBuilder()
        .withId("team-orcs")
        .withName("Green Bay Orcs")
        .withRosterName(RosterName.ORC)
        .withPlayers(11)
        .build(),
      new TeamTestBuilder()
        .withId("team-humans")
        .withName("River Vale Humans")
        .withRosterName(RosterName.HUMAN)
        .withPlayers(11)
        .build(),
    ]);
    await act(async () => {
      root.render(
        <MemoryRouter>
          <TeamSelect />
        </MemoryRouter>
      );
    });

    expect(openSlot(container, "Home").textContent).toContain("Green Bay Orcs");
    expect(container.querySelector('[aria-label="Match style"]')).toBeNull();
    expect(container.textContent).not.toContain("Choose the pitch");
    expect(container.textContent).not.toMatch(/neon/i);
  });
});

function buttonIn(scope: Element, text: string): HTMLButtonElement {
  return fixtureValue(
    [...scope.querySelectorAll("button")].find((button) =>
      button.textContent.includes(text)
    )
  );
}

function libraryTeam(templateIndex: number, id: string, name: string): Team {
  const template = fixtureValue(getComputerTeamTemplates()[templateIndex]);
  const team = { ...createComputerTeamFromTemplate(template.id), id, name };
  delete team.computerCoached;
  delete team.computerTemplateId;
  return team;
}

describe("TeamSelect random opponent", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    localStorage.clear();
    await saveTeams([
      libraryTeam(0, "team-a", "Library Team A"),
      libraryTeam(1, "team-b", "Library Team B"),
    ]);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <MemoryRouter>
          <TeamSelect />
        </MemoryRouter>
      );
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("picks an opponent other than Player 1's team and enables Start", () => {
    const homePicker = openSlot(container, "Home");
    act(() => {
      buttonIn(homePicker, "Library Team A").click();
    });
    const awayPicker = openSlot(container, "Away");
    act(() => {
      buttonIn(awayPicker, "Random").click();
    });

    expect(slotButton(container, "Away").getAttribute("aria-label")).toContain("Library Team B");
    expect(buttonIn(container, "Start Game").disabled).toBe(false);
  });

  it("picks a computer team when Player 2 is the computer", () => {
    act(() => {
      buttonIn(container, "Versus computer").click();
    });

    const computerPicker = openSlot(container, "Computer");

    act(() => {

      buttonIn(computerPicker, "Random").click();

    });

    const label = slotButton(container, "Computer").getAttribute("aria-label");
    expect(label).toContain("Change team");
    expect(label).not.toContain("Library Team");
  });
});

function MatchStart() {
  return <p data-testid="match-start">{JSON.stringify(useLocation().state)}</p>;
}

describe("TeamSelect counted friendly", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    localStorage.clear();
    await saveTeams([libraryTeam(0, "team-a", "Library Team A")]);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <MemoryRouter initialEntries={["/select-team"]}>
          <Routes>
            <Route path="/select-team" element={<TeamSelect />} />
            <Route path="/play/computer" element={<MatchStart />} />
          </Routes>
        </MemoryRouter>
      );
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("offers the toggle against the computer and carries it into the match", () => {
    act(() => {
      buttonIn(container, "Versus computer").click();
    });
    const homePicker = openSlot(container, "Home");
    act(() => {
      buttonIn(homePicker, "Library Team A").click();
    });
    const computerPicker = openSlot(container, "Computer");
    act(() => {
      buttonIn(computerPicker, "Random").click();
    });
    const toggle = fixtureValue(
      [...container.querySelectorAll("label")].find((label) =>
        label.textContent.includes("Count this game")
      )
    );
    act(() => {
      fixtureValue(toggle.querySelector("input")).click();
    });
    act(() => {
      buttonIn(container, "Start Game").click();
    });

    expect(
      container.querySelector('[data-testid="match-start"]')?.textContent
    ).toContain('"progressionEnabled":true');
  });
});

describe("TeamSelect layout", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <MemoryRouter>
          <TeamSelect />
        </MemoryRouter>
      );
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  const blocks = () =>
    [...container.querySelectorAll(":scope .mn-matchup > *")].map(
      (block) => block.className
    );

  it("keeps the same blocks on screen whichever opponent is chosen", () => {
    const sameScreen = blocks();
    act(() => {
      buttonIn(container, "Versus computer").click();
    });
    const computer = blocks();
    act(() => {
      buttonIn(container, "Online").click();
    });
    const online = blocks();

    expect(sameScreen.length).toBe(4);
    expect(computer.length).toBe(4);
    expect(online.length).toBe(4);
    expect(sameScreen[3]).toContain("mn-reserved");
    expect(computer[3]).not.toContain("mn-reserved");
    expect(online[3]).toContain("mn-reserved");
  });
});
