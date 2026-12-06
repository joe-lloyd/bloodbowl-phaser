import { fixtureValue } from "../../../src/testing/fixtureValue";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlayerDevelopment } from "../../../src/ui/components/hud/PlayerDevelopment";
import {
  loadTeams,
  saveTeams,
  setTeamRepository,
} from "../../../src/game/managers/TeamManager";
import { getRosterByRosterName } from "../../../src/data/RosterTemplates";
import {
  applyAdvancement,
  rollPendingRandomPrimary,
} from "../../../src/game/progression/progression";
import { createPlayer, type Player } from "../../../src/types/Player";
import {
  getSkill,
  SKILL_DEFINITIONS,
  SkillCategory,
  SkillType,
} from "../../../src/types/Skills";
import {
  calculateTeamValue,
  createTeam,
  RosterName,
  type Team,
} from "../../../src/types/Team";

function savedTeam(spp: number): { team: Team; playerId: string } {
  const roster = getRosterByRosterName(RosterName.HUMAN);
  const team = createTeam(
    "Development Test",
    RosterName.HUMAN,
    { primary: 0, secondary: 0 },
    roster.rerollCost
  );
  team.players = roster.playerTemplates.map((template, index) =>
    createPlayer(template, team.id, index + 1)
  );
  team.teamValue = calculateTeamValue(team);
  const player = fixtureValue(team.players.find((p) => (p.primary ?? []).length > 0));
  player.spp = spp;
  saveTeams([team]);
  return { team, playerId: player.id };
}

function dice(...values: number[]) {
  let index = 0;
  return { rollDie: () => fixtureValue(values[index++ % values.length]) };
}

function candidateSkills(roll: Player["pendingAdvancementRoll"]): SkillType[] {
  return roll?.kind === "random-primary"
    ? roll.candidates.map((candidate) => candidate.skill)
    : [];
}

function pendingEntries(team: Team) {
  return team.pendingDevelopment ?? [];
}

function addSkillAdvancement(player: Player, skill: SkillType): void {
  const earlier = player.advancements ?? [];
  player.skills.push(getSkill(skill));
  player.advancements = [
    ...earlier,
    {
      id: `adv-${String(earlier.length + 1)}`,
      type: "primary-skill",
      name: skill,
      sppCost: 0,
      valueIncrease: 0,
    },
  ];
}

function fullDisk(): void {
  const disk = localStorage;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => disk.getItem(key),
    setItem: () => {
      throw new DOMException("quota exceeded", "QuotaExceededError");
    },
    removeItem: (key: string) => {
      disk.removeItem(key);
    },
    clear: () => {
      disk.clear();
    },
  });
}

function refuseCloudSave(): void {
  const library = loadTeams();
  setTeamRepository({
    loadTeams: () => structuredClone(library),
    saveTeams: () => Promise.reject(new Error("Cloud offline")),
    deleteTeam: () => undefined,
  });
}

async function click(element: Element) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });
}

function choose(select: HTMLSelectElement, value: string) {
  const setter = fixtureValue(fixtureValue(Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    "value"
  )).set);
  act(() => {
    setter.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function storedPlayer(teamId: string, playerId: string) {
  return fixtureValue(fixtureValue(loadTeams()
    .find((t) => t.id === teamId))
    .players.find((p) => p.id === playerId));
}

describe("PlayerDevelopment", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    setTeamRepository(null);
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  async function renderFromStorage(
    teamId: string,
    playerId: string,
    rng: { rollDie: () => number }
  ) {
    const team = fixtureValue(loadTeams().find((t) => t.id === teamId));
    const player = fixtureValue(team.players.find((p) => p.id === playerId));
    await act(async () => {
      root.render(
        <PlayerDevelopment player={player} team={team} rngService={rng} />
      );
    });
  }

  async function reload(
    teamId: string,
    playerId: string,
    rng: { rollDie: () => number }
  ) {
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await renderFromStorage(teamId, playerId, rng);
  }

  function option(kind: string) {
    return fixtureValue(container.querySelector<HTMLButtonElement>(
      `[data-testid="advancement-${kind}"]`
    ));
  }

  const waitForDice = () =>
    vi.waitFor(
      async () => {
        await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
        expect(
          container.querySelector('[data-testid="advancement-form"]')
        ).not.toBeNull();
      },
      { timeout: 4500 }
    );

  const offered = () =>
    [...container.querySelectorAll<HTMLElement>('[data-testid="random-candidate"]')].map((button) => button.dataset["skill"]);

  function buttonWithText(text: string) {
    return [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(text)
    );
  }

  it("only lets the coach pick advancements they can afford, and shows nothing else until they do", async () => {
    const { team, playerId } = savedTeam(4);
    await renderFromStorage(team.id, playerId, dice(1));

    expect(container.textContent).toContain("4 SPP");
    expect(option("random-primary").disabled).toBe(false);
    expect(option("chosen-primary").disabled).toBe(true);
    expect(option("chosen-primary").textContent).toContain("needs 2 more");
    expect(option("chosen-secondary").disabled).toBe(true);
    expect(option("characteristic").disabled).toBe(true);

    expect(container.querySelectorAll("select")).toHaveLength(0);

    await click(option("random-primary"));
    expect(
      container.querySelector('select[aria-label="Skill category"]')
    ).not.toBeNull();

    expect(container.querySelector('select[aria-label="Skill"]')).toBeNull();
  });

  it("saves rolled candidates at once and shows the same roll after a reload", async () => {
    const { team, playerId } = savedTeam(20);
    const player = fixtureValue(team.players.find((p) => p.id === playerId));
    await renderFromStorage(team.id, playerId, dice(1, 2, 4, 5));

    await click(option("random-primary"));
    choose(
      fixtureValue(container.querySelector<HTMLSelectElement>(
        'select[aria-label="Skill category"]'
      )),
      fixtureValue(fixtureValue(player.primary)[0])
    );
    await click(fixtureValue(buttonWithText("Roll two candidates")));

    const rolled = storedPlayer(team.id, playerId).pendingAdvancementRoll;
    expect(rolled).toMatchObject({ kind: "random-primary" });

    await reload(team.id, playerId, dice(6));
    const shown = offered();
    expect(shown.length).toBeGreaterThan(0);
    expect(candidateSkills(rolled)).toEqual(expect.arrayContaining(shown));
    expect(buttonWithText("Roll two candidates")).toBeUndefined();

    expect(option("chosen-primary").disabled).toBe(true);
    expect(option("characteristic").disabled).toBe(true);
    expect(
      fixtureValue(container.querySelector<HTMLSelectElement>(
        'select[aria-label="Skill category"]'
      )).disabled
    ).toBe(true);

    await click(fixtureValue(container.querySelector('[data-testid="random-candidate"]')));
    const after = storedPlayer(team.id, playerId);
    expect(after.pendingAdvancementRoll).toBeUndefined();
    expect(candidateSkills(rolled)).toContain(fixtureValue(after.advancements?.[0]).name);
    expect(after.spp).toBe(17);
  });

  it("rolls again before saving when a roll lands on a skill the player has", async () => {
    const { team, playerId } = savedTeam(20);
    const stored = fixtureValue(loadTeams().find((t) => t.id === team.id));
    const player = fixtureValue(stored.players.find((p) => p.id === playerId));
    expect(player.primary).toContain(SkillCategory.GENERAL);

    for (const skill of [SkillType.BLOCK, SkillType.DAUNTLESS]) {
      addSkillAdvancement(player, skill);
    }
    saveTeams([stored]);
    const owned = storedPlayer(team.id, playerId)
      .skills.map((skill) => skill.type);
    expect(owned).toEqual(
      expect.arrayContaining([SkillType.BLOCK, SkillType.DAUNTLESS])
    );

    await renderFromStorage(team.id, playerId, dice(1, 1, 4, 1, 1, 2, 1, 3));

    await click(option("random-primary"));
    choose(
      fixtureValue(container.querySelector<HTMLSelectElement>(
        'select[aria-label="Skill category"]'
      )),
      SkillCategory.GENERAL
    );
    await click(fixtureValue(buttonWithText("Roll two candidates")));

    const expected = ["4, 1: Steady Footing", "1, 3: Fend"];
    const shownNow = () =>
      [...container.querySelectorAll('[data-testid="random-candidate"]')].map((button) => button.firstElementChild?.textContent);
    expect(shownNow()).toEqual([]);
    await waitForDice();
    expect(
      [...container.querySelectorAll('[data-testid="random-candidate"]')].map((button) => button.lastElementChild?.textContent)
    ).toEqual([
      SKILL_DEFINITIONS[SkillType.STEADY_FOOTING].description,
      SKILL_DEFINITIONS[SkillType.FEND].description,
    ]);
    expect(shownNow()).toEqual(expected);
    expect(storedPlayer(team.id, playerId).pendingAdvancementRoll).toMatchObject({
      candidates: [
        { skill: SkillType.STEADY_FOOTING },
        { skill: SkillType.FEND },
      ],
    });

    await reload(team.id, playerId, dice(1, 1));
    expect(shownNow()).toEqual(expected);
  });

  it("saves the Characteristic D8 so a reload shows the same result", async () => {
    const { team, playerId } = savedTeam(20);
    await renderFromStorage(team.id, playerId, dice(3));
    await click(option("characteristic"));
    await click(fixtureValue(buttonWithText("Roll D8")));
    expect(buttonWithText("Improve")).toBeUndefined();
    await waitForDice();
    expect(container.textContent).toContain("Rolled 3");

    await reload(team.id, playerId, dice(8));
    expect(container.textContent).toContain("Rolled 3");
    expect(buttonWithText("Roll D8")).toBeUndefined();
    expect(option("random-primary").disabled).toBe(true);
  });

  async function rollCandidatesFor(category: string) {
    await click(option("random-primary"));
    choose(
      fixtureValue(container.querySelector<HTMLSelectElement>(
        'select[aria-label="Skill category"]'
      )),
      category
    );
    await click(fixtureValue(buttonWithText("Roll two candidates")));
    await waitForDice();
  }

  it("keeps a roll another tab already saved instead of rolling again", async () => {
    const { team, playerId } = savedTeam(20);
    const category = fixtureValue(fixtureValue(team.players.find((p) => p.id === playerId)).primary)[0];
    await renderFromStorage(team.id, playerId, dice(6));

    const otherTab = fixtureValue(loadTeams().find((t) => t.id === team.id));
    const otherRoll = rollPendingRandomPrimary(
      fixtureValue(otherTab.players.find((p) => p.id === playerId)),
      fixtureValue(category),
      dice(1, 2, 4, 5)
    );
    saveTeams([otherTab]);

    await rollCandidatesFor(fixtureValue(category));

    expect(storedPlayer(team.id, playerId).pendingAdvancementRoll).toEqual(
      otherRoll
    );
    const shown = offered();
    expect(shown.length).toBeGreaterThan(0);
    expect(candidateSkills(otherRoll)).toEqual(expect.arrayContaining(shown));
  });

  it("shows no roll and says so when the roll cannot be saved", async () => {
    const { team, playerId } = savedTeam(20);
    const category = fixtureValue(fixtureValue(team.players.find((p) => p.id === playerId)).primary)[0];
    await renderFromStorage(team.id, playerId, dice(1, 2, 4, 5));
    fullDisk();

    await rollCandidatesFor(fixtureValue(category));

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "could not be saved"
    );
    expect(offered()).toEqual([]);
    expect(container.querySelector('[data-testid="roll-tray"]')).toBeNull();
    expect(
      storedPlayer(team.id, playerId).pendingAdvancementRoll
    ).toBeUndefined();
  });

  it("shows no dice and keeps no roll when the account refuses the save", async () => {
    const { team, playerId } = savedTeam(20);
    await renderFromStorage(team.id, playerId, dice(3));
    refuseCloudSave();
    await click(option("characteristic"));
    await click(fixtureValue(buttonWithText("Roll D8")));

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Cloud offline"
    );
    expect(container.querySelector('[data-testid="roll-tray"]')).toBeNull();
    expect(
      storedPlayer(team.id, playerId).pendingAdvancementRoll
    ).toBeUndefined();
    expect(buttonWithText("Roll D8")?.textContent).toContain("Roll D8");
  });

  it("shows both saved pairs when they rolled the same skill", async () => {
    const { team, playerId } = savedTeam(20);
    const stored = fixtureValue(loadTeams().find((t) => t.id === team.id));
    const roll = rollPendingRandomPrimary(
      fixtureValue(stored.players.find((p) => p.id === playerId)),
      SkillCategory.GENERAL,
      dice(1, 1, 2, 1)
    );
    expect(candidateSkills(roll)).toEqual([SkillType.BLOCK, SkillType.BLOCK]);
    await saveTeams([stored]);
    await renderFromStorage(team.id, playerId, dice(6));
    expect(
      [...container.querySelectorAll('[data-testid="random-candidate"]')].map((button) => button.firstElementChild?.textContent)
    ).toEqual(["1, 1 and 2, 1: Block"]);
  });

  it("spends the roll and resolves the Advanced League entry", async () => {
    const { team, playerId } = savedTeam(15);
    const stored = fixtureValue(loadTeams().find((t) => t.id === team.id));
    stored.pendingDevelopment = [
      {
        id: "entry-1",
        kind: "advanced-league-advancement",
        playerId,
      } as NonNullable<Team["pendingDevelopment"]>[number],
    ];
    saveTeams([stored]);
    const category = fixtureValue(fixtureValue(team.players.find((p) => p.id === playerId)).primary)[0];
    await renderFromStorage(team.id, playerId, dice(1, 2, 4, 5));
    await rollCandidatesFor(fixtureValue(category));

    await click(fixtureValue(container.querySelector('[data-testid="random-candidate"]')));

    const after = fixtureValue(loadTeams().find((t) => t.id === team.id));
    expect(pendingEntries(after)).toHaveLength(0);
    expect(
      fixtureValue(after.players.find((p) => p.id === playerId)).advancements
    ).toHaveLength(1);
  });

  it("refuses a candidate another window has already spent, and shows the latest state", async () => {
    const { team, playerId } = savedTeam(20);
    const category = fixtureValue(fixtureValue(team.players.find((p) => p.id === playerId)).primary)[0];

    const first = fixtureValue(loadTeams().find((t) => t.id === team.id));
    const roll = rollPendingRandomPrimary(
      fixtureValue(first.players.find((p) => p.id === playerId)),
      fixtureValue(category),
      dice(1, 2, 4, 5)
    );
    saveTeams([first]);
    await renderFromStorage(team.id, playerId, dice(6));
    expect(
      container.querySelectorAll('[data-testid="random-candidate"]').length
    ).toBeGreaterThan(0);

    const candidates = candidateSkills(roll);
    const spent = fixtureValue(candidates[0]);
    const other = fixtureValue(loadTeams().find((t) => t.id === team.id));
    applyAdvancement(fixtureValue(other.players.find((p) => p.id === playerId)), {
      kind: "random-primary",
      skill: spent,
    });
    saveTeams([other]);

    expect(candidates[1]).not.toBe(spent);
    const stale = fixtureValue(
      container.querySelector(
        `[data-testid="random-candidate"]:not([data-skill="${spent}"])`
      )
    );
    await click(stale);

    const after = storedPlayer(team.id, playerId);
    expect(after.advancements).toHaveLength(1);
    expect(after.spp).toBe(17);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "another window"
    );

    expect(
      container.querySelectorAll('[data-testid="random-candidate"]')
    ).toHaveLength(0);
  });
});
