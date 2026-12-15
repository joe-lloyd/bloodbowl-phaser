import { fixtureValue } from "../../src/testing/fixtureValue";
import { act } from "react";
import { type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountInto, unmountFrom } from "../utils/reactMount";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GameEventNames } from "../../src/types/events";
import {
  type OnlineMatch,
  setActiveOnlineMatch,
} from "../../src/network/OnlineMatch";
import { type PendingDecision } from "../../src/headless/protocol";
import { FollowUpDialog } from "../../src/ui/components/hud/FollowUpDialog";
import { RerollDialog } from "../../src/ui/components/hud/RerollDialog";
import { BlockDiceDialog } from "../../src/ui/components/hud/BlockDiceDialog";
import { InducementChoiceDialog } from "../../src/ui/components/hud/InducementChoiceDialog";
import { getSkill, SkillType } from "../../src/types/Skills";
import { BlockResolutionService, type BlockRollData } from "../../src/services/BlockResolutionService";

const rerollPending: PendingDecision = {
  type: "reroll",
  playerId: "team1-player-1",
  chooserTeamId: "team1",
  rollKind: "dodge",
  sources: ["team"],
  roll: 1,
};

const otherCoachCatch = {
  type: "reroll",
  playerId: "team2-player-2",
  chooserTeamId: "team2",
  rollKind: "catch",
  sources: ["skill"],
} as PendingDecision;

const followUpAt66: PendingDecision = {
  type: "follow-up",
  attackerId: "team1-player-2",
  targetSquare: { x: 6, y: 6 },
};

const followUpAt55: PendingDecision = {
  type: "follow-up",
  attackerId: "team1-player-1",
  targetSquare: { x: 5, y: 5 },
};

const during = (run: () => void) =>
  act(async () => {
    run();
    await Promise.resolve();
  });

async function untilTextShows(container: HTMLElement, text: string) {
  for (
    let attempt = 0;
    attempt < 60 && !container.textContent?.includes(text);
    attempt++
  ) {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
  }
}

describe("online dialogs", () => {
  let container: HTMLDivElement;
  let root: Root;
  let eventBus: EventBus;
  let mayAct = true;
  let pending: PendingDecision | null = null;
  let team1Ids: string[];
  let team2Ids: string[];

  beforeEach(() => {
    const game = new HeadlessGame({ seed: 1 });
    eventBus = new EventBus();
    ServiceContainer.initialize({ eventBus: eventBus, teams: [game.ctx.teams[0], game.ctx.teams[1]] });
    team1Ids = game.ctx.teams[0].players.map((p) => p.id);
    team2Ids = game.ctx.teams[1].players.map((p) => p.id);
    setActiveOnlineMatch({
      mayAct: () => mayAct,
      pendingDecision: () => pending,
    } as OnlineMatch);
    ({ container, root } = mountInto());
  });

  afterEach(async () => {
    await unmountFrom(container, root);
    setActiveOnlineMatch(null);
    ServiceContainer.reset();
    vi.useRealTimers();
  });

  const askReroll = () => {
    eventBus.emit(GameEventNames.DecisionRequested, {
      type: "reroll",
      playerId: team1Ids[0],
      chooserTeamId: "team1",
      rollKind: "dodge",
      sources: ["team"],
      roll: 1,
    } as never);
  };

  const showFollowUp = () =>
    act(async () => {
      root.render(<FollowUpDialog eventBus={eventBus} />);
    });

  const promptFollowUp = async (
    attackerId: string,
    targetSquare: { x: number; y: number },
    repeat = false
  ) => {
    await act(async () => {
      eventBus.emit(GameEventNames.UI_FollowUpPrompt, {
        attackerId,
        targetSquare,
        ...(repeat && { repeat: true }),
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  };

  it("shows a re-roll prompt to the coach who rolled it", async () => {
    mayAct = true;
    pending = rerollPending;
    await act(async () => {
      root.render(<RerollDialog eventBus={eventBus} />);
    });
    await act(async () => {
      askReroll();
    });
    expect(container.textContent).toContain("Re-roll");
  });

  it("drops the other coach's potion choice once the match moves on", () => {
    const potion: Extract<PendingDecision, { type: "inducement-choice" }> = {
      type: "inducement-choice",
      kind: "magic-potion",
      chooserTeamId: "team2",
      playerIds: team2Ids.slice(0, 2),
      optional: true,
    };
    mayAct = false;
    pending = potion;
    act(() => {
      root.render(<InducementChoiceDialog eventBus={eventBus} />);
    });
    act(() => {
      eventBus.emit(GameEventNames.DecisionRequested, potion);
    });
    expect(container.textContent).not.toContain("Magic Potion");

    mayAct = true;
    pending = null;
    act(() => {
      root.render(<InducementChoiceDialog eventBus={eventBus} />);
    });
    expect(container.textContent).toBe("");
  });

  it("does not show a follow-up the computer has already answered", async () => {
    mayAct = true;
    pending = null;
    await showFollowUp();
    await promptFollowUp("team2-player-1", { x: 5, y: 5 }, true);
    expect(container.textContent).not.toContain("Follow Up?");
  });

  it("keeps a newer follow-up when an older one's repeat arrives", async () => {
    mayAct = true;
    pending = followUpAt66;
    await showFollowUp();
    await promptFollowUp("team1-player-2", { x: 6, y: 6 });
    expect(container.textContent).toContain("Follow Up?");
    await promptFollowUp("team1-player-1", { x: 5, y: 5 }, true);
    expect(container.textContent).toContain("Follow Up?");
  });

  it("shows a held follow-up even if an older repeat arrived meanwhile", async () => {
    mayAct = false;
    pending = otherCoachCatch;
    await showFollowUp();
    await act(async () => {
      eventBus.emit(GameEventNames.UI_FollowUpPrompt, {
        attackerId: "team1-player-2",
        targetSquare: { x: 6, y: 6 },
      });
      eventBus.emit(GameEventNames.UI_FollowUpPrompt, {
        attackerId: "team1-player-1",
        targetSquare: { x: 5, y: 5 },
        repeat: true,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    mayAct = true;
    pending = followUpAt66;
    await act(() => new Promise((resolve) => setTimeout(resolve, 450)));
    expect(container.textContent).toContain("Follow Up?");
  });

  it("waits for a new follow-up's own prompt after an old repeat", async () => {
    mayAct = true;
    pending = null;
    await showFollowUp();
    await promptFollowUp("team1-player-1", { x: 5, y: 5 }, true);

    pending = followUpAt66;
    await act(() => new Promise((resolve) => setTimeout(resolve, 450)));
    expect(container.textContent).not.toContain("Follow Up?");

    await promptFollowUp("team1-player-2", { x: 6, y: 6 });
    expect(container.textContent).toContain("Follow Up?");
  });

  it("shows a follow-up handed back after the other coach's decision", async () => {
    mayAct = false;
    pending = otherCoachCatch;
    await showFollowUp();
    await promptFollowUp("team1-player-1", { x: 5, y: 5 }, true);
    expect(container.textContent).not.toContain("Follow Up?");

    mayAct = true;
    pending = followUpAt55;
    await act(() => new Promise((resolve) => setTimeout(resolve, 450)));
    expect(container.textContent).toContain("Follow Up?");
  });

  it("does not show it on the other coach's screen", async () => {
    mayAct = false;
    await act(async () => {
      root.render(<RerollDialog eventBus={eventBus} />);
    });
    await act(async () => {
      askReroll();
    });
    expect(container.innerHTML).toBe("");
  });

  it("matches the chosen die to the skills under each player", async () => {
    mayAct = true;
    const game = ServiceContainer.getInstance().gameService;
    const attacker = fixtureValue(game.getPlayerById(fixtureValue(team1Ids[0])));
    const defender = fixtureValue(game.getPlayerById(fixtureValue(team2Ids[0])));
    attacker.skills = [getSkill(SkillType.BLOCK), getSkill(SkillType.CATCH)];
    defender.skills = [getSkill(SkillType.WRESTLE), getSkill(SkillType.DODGE)];
    act(() => {
      root.render(<BlockDiceDialog eventBus={eventBus} />);
    });
    const roll = {
      attackerId: attacker.id,
      defenderId: defender.id,
      numDice: 2,
      isAttackerChoice: true,
      results: [2, 1].map((face) => BlockResolutionService.mapRollToResult(face)),
    };
    act(() => {
      eventBus.emit(GameEventNames.BlockDiceRolled, roll);
    });
    await untilTextShows(container, "Pick a die");
    const badges = () => [...container.querySelectorAll("[data-block-skill]")].map(
      (tag) => [tag.getAttribute("data-block-skill"), tag.textContent, tag.getAttribute("data-active")]
    );
    expect(badges()).toEqual([["Attacker", "Block", "true"], ["Defender", "Wrestle", "true"]]);
    act(() => {
      eventBus.emit(GameEventNames.DecisionResolved, { type: "block-dice", result: "skull" });
    });
    expect(badges()).toEqual([["Attacker", "Block", "false"], ["Defender", "Wrestle", "false"]]);
    expect(container.textContent).toContain("Attacker Down");
  });

  it("keeps Frenzy's second dice visible after the first result's hold timer expires", async () => {
    vi.useFakeTimers();
    mayAct = true;
    await act(async () => {
      root.render(<BlockDiceDialog eventBus={eventBus} />);
    });
    const roll = {
      attackerId: fixtureValue(team1Ids[0]),
      defenderId: fixtureValue(team2Ids[0]),
      numDice: 1,
      isAttackerChoice: true,
      results: [{ type: "push", label: "Push", icon: "" }],
      teamRerollAvailable: true,
      proAvailable: false,
      brawlerAvailable: false,
    } satisfies BlockRollData;
    await act(async () => {
      eventBus.emit(GameEventNames.BlockDiceRolled, roll);
    });
    await act(async () => {
      eventBus.emit(GameEventNames.DecisionResolved, {
        type: "block-dice",
        result: "push",
      });
    });
    expect(container.textContent).toContain("✓ Push");
    await act(async () => vi.advanceTimersByTime(500));
    await act(async () => {
      eventBus.emit(GameEventNames.BlockDiceRolled, { ...roll });
    });
    await act(async () => vi.advanceTimersByTime(1500));

    expect(
      container.querySelector('[data-testid="block-dice-dialog"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="block-die-0"]')
    ).not.toBeNull();
    expect(container.textContent).not.toContain("✓ Push");
  });

  it.each([
    { coach: "its own coach", mine: true, picks: [0] },
    { coach: "the other coach", mine: false, picks: [] },
  ])(
    "a lone block die with no re-roll: after a second, $coach's client picks $picks",
    async ({ mine, picks }) => {
      vi.useFakeTimers();
      mayAct = mine;
      const picked: number[] = [];
      eventBus.on(GameEventNames.UI_BlockResultSelected, ({ index }) => {
        picked.push(index);
      });
      await during(() => {
        root.render(<BlockDiceDialog eventBus={eventBus} />);
      });
      await during(() => {
        eventBus.emit(GameEventNames.BlockDiceRolled, {
          attackerId: fixtureValue(team1Ids[0]),
          defenderId: fixtureValue(team2Ids[0]),
          numDice: 1,
          isAttackerChoice: true,
          results: [{ type: "push", label: "Push", icon: "" }],
        });
      });
      await during(() => {
        vi.advanceTimersByTime(900);
      });
      expect(picked).toEqual([]);
      await during(() => {
        vi.advanceTimersByTime(200);
      });
      expect(picked).toEqual(picks);
    }
  );

  it("shows the other coach's block dice and then the face they picked", async () => {
    mayAct = false;
    await act(async () => {
      root.render(<BlockDiceDialog eventBus={eventBus} />);
    });
    const roll = {
      attackerId: team1Ids[0],
      defenderId: team2Ids[0],
      numDice: 2,
      isAttackerChoice: true,
      results: [{ type: "pow" }, { type: "skull" }],
    } as unknown as BlockRollData;
    await act(async () => {
      eventBus.emit(GameEventNames.BlockDiceRolled, roll);
    });
    expect(container.innerHTML).toContain("block-dice-dialog");

    await untilTextShows(container, "The other coach is choosing");
    expect(container.textContent).toContain("The other coach is choosing");

    await act(async () => {
      eventBus.emit(GameEventNames.DecisionResolved, {
        type: "block-dice",
        result: "pow",
      });
    });
    expect(container.textContent).toContain("Chosen: POW");

    await act(async () => new Promise((resolve) => setTimeout(resolve, 1600)));
    expect(container.innerHTML).toBe("");
  });
});
