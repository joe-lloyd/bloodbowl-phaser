import { readReply } from "../boundary/rustHost";
import { drawsFor } from "../game/presentation/screenSettled";
import { GameEventNames } from "../types/events";
import type { RustMatch } from "./RustMatch";

export function startLab({ start, seed, host, mirror, eventBus }: RustMatch): () => void {
  const { scenario, expectedOutcome, rehearsal } = start.lab ?? {};
  const { turn } = mirror.state;
  const clear = drawsFor(eventBus, () => host.caughtUp());
  eventBus.tell(GameEventNames.TurnStarted, {
    teamId: turn.teamId,
    turnNumber: turn.turnNumber,
    isHalf2: turn.isHalf2,
  });
  eventBus.tell(GameEventNames.TurnDataUpdated, { spend: turn.spend });
  if (rehearsal) {
    const kick = setTimeout(() => {
      try {
        const { ok, reason } = readReply(host.rehearseKickoff(rehearsal));
        if (!ok) eventBus.tell(GameEventNames.UI_Notification, reason ?? "Kickoff failed");
      } catch (error) {
        eventBus.tell(GameEventNames.UI_Notification, String(error));
      }
    }, 400);
    return () => { clearTimeout(kick); clear(); };
  }
  if (scenario) {
    const url = new URL(location.href);
    url.searchParams.set("scenario", scenario.id);
    url.searchParams.set("seed", String(seed));
    history.replaceState(history.state, "", url);
    eventBus.tell(GameEventNames.UI_Notification, `Loaded Scenario: ${scenario.name}`);
    eventBus.tell(GameEventNames.ScenarioLoaded, { name: scenario.name, seed, expectedOutcome });
  }
  return clear;
}
