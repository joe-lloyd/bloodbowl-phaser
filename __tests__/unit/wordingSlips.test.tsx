import { fixtureValue } from "../../src/testing/fixtureValue";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GameEventNames } from "../../src/types/events";
import { RouteSummary, TargetRollPreview } from "../../src/ui/components/hud/RollPreviews";
import { SkillType } from "../../src/types/Skills";
import { RerollDialog } from "../../src/ui/components/hud/RerollDialog";
import {
  appendBallRoll,
  ballMovementText,
} from "../../src/ui/components/hud/ballMovementLog";
import { secondsLeftText } from "../../src/ui/pages/TurnClock";
import { buttonLabel } from "../utils/test-helpers";

let container: HTMLDivElement;
let root: Root;
let bus: EventBus;

beforeEach(() => {
  bus = new EventBus();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  ServiceContainer.reset();
});

it("names each roll of the route in words", async () => {
  await act(async () => {
    root.render(<RouteSummary eventBus={bus} />);
  });
  await act(async () => {
    bus.emit(GameEventNames.UI_RoutePreview, {
      movementLeft: 0,
      riskySteps: 2,
      rolls: [
        { type: "dodge", target: 3, square: { x: 4, y: 4 }, reroll: null },
        { type: "rush", target: 2, square: { x: 5, y: 4 }, reroll: null },
      ],
      rerolls: [],
    });
  });
  expect(
    container.querySelector('[data-testid="route-rolls"]')?.textContent
  ).toBe("Dodge 3+Rush 2+");
});

it("logs a thrown team-mate's scatter as the team-mate's", () => {
  const scatter = appendBallRoll(null, {
    rollType: "Team-mate Scatter",
    diceType: "d8",
    value: [1, 2, 3],
    total: 6,
    description: "Team-mate Scatter: 1, 2, 3",
  });
  expect(scatter && ballMovementText(scatter)).toBe(
    "Team-mate scattered 3 squares"
  );
});

it("says one second, not one seconds", () => {
  expect(secondsLeftText(1000)).toBe("1 second left");
  expect(secondsLeftText(15_000)).toBe("15 seconds left");
});

it("keeps RE-ROLL whole on the re-roll button", async () => {
  const game = new HeadlessGame({ seed: 1 });
  ServiceContainer.initialize({ eventBus: bus, teams: [game.ctx.teams[0], game.ctx.teams[1]] });
  game.ctx.teams[0].rerolls = 2;
  ServiceContainer.getInstance().gameService.getState().turn.teamId =
    game.ctx.teams[0].id;
  await act(async () => {
    root.render(<RerollDialog eventBus={bus} />);
  });
  await act(async () => {
    bus.emit(GameEventNames.DecisionRequested, {
      type: "reroll",
      playerId: fixtureValue(game.ctx.teams[0].players[0]).id,
      chooserTeamId: game.ctx.teams[0].id,
      rollKind: "dodge",
      sources: ["team"],
      roll: 1,
    });
  });
  const button = container.querySelector('[data-testid="reroll-use-team"]');
  expect(buttonLabel(button)).toBe("USE TEAM RE-ROLL (2 left)");
  expect(button?.querySelector(".whitespace-nowrap")?.textContent).toBe(
    "RE-ROLL"
  );
});

it("marks the Catch on a throw hover with the re-roll loop instead of a plus", () => {
  act(() => {
    root.render(<TargetRollPreview eventBus={bus} />);
  });
  act(() => {
    bus.emit(GameEventNames.UI_TargetRollPreview, {
      square: { x: 15, y: 8 },
      anchor: { x: 0.5, y: 0.5 },
      lines: [
        { name: "Short Pass", target: 5, reroll: null },
        { name: "Catch", target: 3, reroll: SkillType.CATCH },
      ],
      danger: false,
    });
  });
  const preview = fixtureValue(container.querySelector('[data-testid="target-roll-preview"]'));
  expect(preview.textContent).toBe("Short Pass: 5+Catch: 3");
  expect(preview.querySelector('[aria-label="Catch re-roll"]')).not.toBeNull();
});
