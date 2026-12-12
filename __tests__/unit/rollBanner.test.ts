import { afterEach, expect, it } from "vitest";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  type RollBannerText,
  RollPresentation,
} from "../../src/ui/components/hud/rollBannerState";
import { humanTeamOf } from "../utils/league-team-fixture";

afterEach(() => {
  ServiceContainer.reset();
});

it("shows only the kept armour dice and separates the assist from the roll", () => {
  const away = humanTeamOf("away", 7);
  const player = fixtureValue(away.players[0]);
  ServiceContainer.initialize({
    eventBus: new EventBus(),
    teams: [humanTeamOf("home", 7), away],
  });
  const banners: (RollBannerText | null)[] = [];
  const display = new RollPresentation((text) => {
    banners.push(text);
  });
  const rollType = `Foul Armour Roll (${player.playerName})`;
  const first = { seq: 1, rollType };
  const kept = { seq: 2, rollType };

  display.onThrow({ ...first, stage: "queued" });
  display.onThrow({ ...first, stage: "thrown" });
  display.onThrow({ ...kept, stage: "queued" });
  display.onArmour({ playerId: player.id, rollType, armor: 9, roll: 6, broken: false });
  display.onThrow({ ...first, stage: "landed", faces: [1, 1] });
  expect(banners.at(-1)).toEqual({
    headline: "Armour Roll",
    subtitle: `${player.playerName} · re-rolled`,
    result: false,
  });
  display.onThrow({ ...first, stage: "done" });
  display.onThrow({ ...kept, stage: "thrown" });
  expect(banners.at(-1)).toEqual({
    headline: "Armour Roll",
    subtitle: `${player.playerName} · AV 9+`,
    result: false,
  });
  display.onThrow({ ...kept, stage: "landed", faces: [4, 1] });
  expect(banners.at(-1)).toEqual({
    headline: "Armour Holds",
    subtitle: `${player.playerName} · +1 modifier · 6 against AV 9+`,
    dice: "4 + 1 = 5",
    result: true,
  });
  display.onThrow({ ...kept, stage: "done" });
  expect(banners.at(-1)).toBeNull();
});
