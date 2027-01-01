import { act } from "react";
import { type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ARGUE_DECISION } from "../../../src/game/operations/refereeCall";
import { BRIBE_DECISION } from "../../../src/game/inducements/bribes";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { EventBus } from "../../../src/services/EventBus";
import { ServiceContainer } from "../../../src/services/ServiceContainer";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { GameEventNames } from "../../../src/types/events";
import { ReactionDialog } from "../../../src/ui/components/hud/ReactionDialog";
import { SentOffCard } from "../../../src/ui/components/hud/SentOffCard";
import { mountInto, unmountFrom } from "../../utils/reactMount";

let container: HTMLDivElement;
let root: Root;
let eventBus: EventBus;
let playerId: string;

beforeEach(() => {
  const game = new HeadlessGame({ seed: 1 });
  eventBus = new EventBus();
  ServiceContainer.initialize({ eventBus, teams: [game.ctx.teams[0], game.ctx.teams[1]] });
  playerId = fixtureValue(game.ctx.teams[0].players[0]).id;
  ({ container, root } = mountInto());
  act(() => {
    root.render(
      <>
        <ReactionDialog eventBus={eventBus} />
        <SentOffCard eventBus={eventBus} />
      </>
    );
  });
});

afterEach(() => unmountFrom(container, root));

const ask = (skill: string) =>
  act(async () => {
    eventBus.emit(GameEventNames.DecisionRequested, {
      type: "reaction",
      playerId,
      chooserTeamId: "team1",
      skill,
      prompt: "the engine's own words",
    });
    await Promise.resolve();
  });

const press = (id: string) =>
  act(async () => {
    container.querySelector<HTMLElement>(`[data-testid=${id}]`)?.click();
    await Promise.resolve();
  });

it("asks to argue, then to bribe, and sends each answer once", async () => {
  const answers: boolean[] = [];
  eventBus.on(GameEventNames.UI_ReactionResponse, ({ accept }) => {
    answers.push(accept);
  });

  await ask(ARGUE_DECISION);
  expect(container.textContent).toContain("Argue the call?");
  expect(container.querySelectorAll("[data-testid=reaction-dialog]")).toHaveLength(0);
  await press("sent-off-yes");
  expect(container.textContent).not.toContain("Argue the call?");

  await ask(BRIBE_DECISION);
  expect(container.textContent).toContain("Bribe the referee?");
  await press("sent-off-no");
  expect(answers).toEqual([true, false]);
});
