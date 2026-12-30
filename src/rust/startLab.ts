import { readReply } from "../boundary/rustHost";
import { labSettings } from "../game/presentation/pauseLab";
import { setPitchSpeed } from "../game/presentation/pitchSpeed";
import { GameEventNames } from "../types/events";
import type { RustMatch } from "./RustMatch";

function watchPause(host: RustMatch["host"]): () => void {
  const lab = labSettings();
  if (!lab) return () => undefined;
  const { scenarioId } = lab.play;
  if (scenarioId === "lab-blitz") host.framePlay(new Int32Array([8, 7, 14, 4]));
  else if (scenarioId === "block-injury-casualty") host.framePlay(new Int32Array([8, 7, 12, 7]));
  else if (scenarioId === "lab-pass") host.framePlay(new Int32Array([2, 2, 10, 5]));
  else host.framePlay(new Int32Array([4, 5, 10, 5]));
  host.setStopDuration(lab.duration);
  let frame: number;
  const sync = () => {
    setPitchSpeed(host.pitchSpeed());
    frame = requestAnimationFrame(sync);
  };
  sync();
  return () => {
    cancelAnimationFrame(frame);
    setPitchSpeed(1);
  };
}

export function startLab({ start, seed, host, mirror, eventBus }: RustMatch): () => void {
  const { scenario, expectedOutcome, rehearsal } = start.lab ?? {};
  const { turn } = mirror.state;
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
    return () => { clearTimeout(kick); };
  }
  if (scenario) {
    const url = new URL(location.href);
    url.searchParams.set("scenario", scenario.id);
    url.searchParams.set("seed", String(seed));
    history.replaceState(history.state, "", url);
    eventBus.tell(GameEventNames.UI_Notification, `Loaded Scenario: ${scenario.name}`);
    eventBus.tell(GameEventNames.ScenarioLoaded, { name: scenario.name, seed, expectedOutcome });
  }
  return watchPause(host);
}
