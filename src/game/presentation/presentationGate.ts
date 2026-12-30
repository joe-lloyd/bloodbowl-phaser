import { type IEventBus } from "../../services/EventBus";
import {
  type DelayProvider,
  waitAtMost,
  waitForCoach,
} from "../core/GameFlowManager";
import { GameEventNames } from "../../types/events";
import type { BallFlight } from "../../types/gameEvents/kickoff";

const presentationIds = { counter: 0 };

const ignoreAcknowledgement = (): void => {};

export function nextPresentationId(prefix: string): string {
  presentationIds.counter += 1;
  return `${prefix}-${String(presentationIds.counter)}`;
}

export function awaitPresentation(
  eventBus: IEventBus,
  delay: DelayProvider,
  presentationId: string,
  timeoutMs: number
): Promise<void> {
  let onAck: (data: { id: string }) => void = ignoreAcknowledgement;
  const shown = new Promise<void>((resolve) => {
    onAck = (data) => {
      if (data?.id === presentationId) resolve();
    };
    eventBus.on(GameEventNames.UI_PresentationAcknowledged, onAck);
  });
  return waitAtMost(delay, shown, timeoutMs).finally(() => {
    eventBus.off(GameEventNames.UI_PresentationAcknowledged, onAck);
  });
}

export function awaitCoach(
  eventBus: IEventBus,
  delay: DelayProvider,
  presentationId: string,
  headlessGuardMs: number
): Promise<void> {
  let onAck: (data: { id: string }) => void = ignoreAcknowledgement;
  const answered = new Promise<void>((resolve) => {
    onAck = (data) => {
      if (data?.id === presentationId) resolve();
    };
    eventBus.on(GameEventNames.UI_PresentationAcknowledged, onAck);
  });
  return waitForCoach(delay, answered, headlessGuardMs).finally(() => {
    eventBus.off(GameEventNames.UI_PresentationAcknowledged, onAck);
  });
}

const CROWD_ATTACK_TIMEOUT_MS = 6000;

export function presentCrowdAttack(eventBus: IEventBus, delay: DelayProvider, playerId: string): Promise<void> {
  const presentationId = nextPresentationId("crowd-attack");
  const shown = awaitPresentation(eventBus, delay, presentationId, CROWD_ATTACK_TIMEOUT_MS);
  eventBus.emit(GameEventNames.CrowdAttacks, { playerId, presentationId });
  return shown;
}

const BALL_FLIGHT_TIMEOUT_MS = 6000;

export function presentBallFlight(eventBus: IEventBus, delay: DelayProvider, flight: BallFlight): Promise<void> {
  const presentationId = nextPresentationId("ball-flight");
  const shown = awaitPresentation(eventBus, delay, presentationId, BALL_FLIGHT_TIMEOUT_MS);
  eventBus.emit(GameEventNames.BallFlight, { ...flight, presentationId });
  return shown;
}
