import { act } from "react";
import type { ServiceContainer } from "../../src/services/ServiceContainer";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GameEventNames } from "../../src/types/events";
import type { Team } from "../../src/types/Team";

export function buttonsLabeled(
  container: HTMLElement,
  label: string
): HTMLButtonElement[] {
  return [...container.querySelectorAll("button")].filter((button) =>
    button.textContent.includes(label)
  );
}

export function buttonLabeled(
  container: HTMLElement,
  label: string
): HTMLButtonElement {
  return fixtureValue(buttonsLabeled(container, label)[0]);
}

export async function pressButton(button: HTMLButtonElement): Promise<void> {
  await act(async () => {
    button.click();
    await Promise.resolve();
  });
}

export async function pressLabeled(
  container: HTMLElement,
  label: string
): Promise<void> {
  await pressButton(buttonLabeled(container, label));
}

export async function rollEveryMvp(container: HTMLElement): Promise<void> {
  for (const button of buttonsLabeled(container, "Roll MVP D6")) {
    await pressButton(button);
  }
}

export function activateBothTeams(
  services: ServiceContainer,
  team1: Team,
  team2: Team
): void {
  services.eventBus.emit(
    GameEventNames.PlayerActivated,
    fixtureValue(team1.players[0]).id
  );
  services.eventBus.emit(
    GameEventNames.PlayerActivated,
    fixtureValue(team2.players[0]).id
  );
}
