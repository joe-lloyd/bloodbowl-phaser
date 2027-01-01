import { DiceWatch } from "../../../game/presentation/diceWatch";
import { PitchNotice } from "../componentWarehouse/HudBanner";
import { kickoffTurnOf } from "../../../game/kickoff/kickRecord";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type IEventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import { GamePhase, SubPhase } from "../../../types/GameState";
import { MatchRegistry } from "../../../services/MatchServices";
import { type Player } from "../../../types/Player";
import { useEventBus } from "../../hooks/useEventBus";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import { PhonePlanBar } from "./ActionPlanCard";
import { useActionPlan } from "./useActionPlan";

export function MovePlanBar({
  eventBus,
  phase,
  activeTeamId,
}: {
  eventBus: IEventBus;
  phase: GamePhase;
  activeTeamId: string | null;
}) {
  const plan = useActionPlan(eventBus);
  const [selected, setSelected] = useState<Player | null>(null);
  useEventBus(eventBus, GameEventNames.PlayerSelected, ({ player }) => {
    setSelected(player);
  });
  useEventBus(eventBus, GameEventNames.TurnStarted, () => {
    setSelected(null);
  });

  const [, setKickoffTick] = useState(0);
  const bump = () => {
    setKickoffTick((tick) => tick + 1);
  };
  useEventBus(eventBus, GameEventNames.BallKicked, bump);
  useEventBus(eventBus, GameEventNames.KickoffEventStepStarted, bump);
  useEventBus(eventBus, GameEventNames.KickoffEventStepResolved, bump);
  useEventBus(eventBus, GameEventNames.KickoffTurnStarted, bump);
  useEventBus(eventBus, GameEventNames.KickoffTurnEnded, bump);

  if (!movesRun(phase)) return null;

  if (plan) return <PhonePlanBar eventBus={eventBus} plan={plan} />;

  const online = getActiveOnlineMatch();
  const mine = !online || online.myTeamId === activeTeamId;
  if (!mine) return null;
  return <MovePlanBarView selected={selected} activeTeamId={activeTeamId} />;
}

function movesRun(phase: GamePhase): boolean {
  if (phase === GamePhase.PLAY) return true;
  if (!MatchRegistry.isInitialized()) return false;
  const state = MatchRegistry.getInstance().gameService.getState();
  return kickoffTurnOf(state)?.play.kind === "actions";
}

export function KickAimHint({ eventBus, phone }: { eventBus: IEventBus; phone: boolean }) {
  const [selected, setSelected] = useState(false);
  const [kicked, setKicked] = useState(false);
  useEventBus(eventBus, GameEventNames.PlayerSelected, ({ player }) => {
    setSelected(player !== null);
  });
  useEventBus(eventBus, GameEventNames.BallKicked, () => { setKicked(true); });

  if (kicked || !MatchRegistry.isInitialized()) return null;
  const game = MatchRegistry.getInstance().gameService;
  if (game.getSubPhase() !== SubPhase.ROLL_KICKOFF || game.getState().kick) return null;
  if (game.getKickoffEventStep() || getActiveOnlineMatch()?.mayAct() === false) return null;
  const initial = phone ? "Tap your kicker, then a square in their half" : "Choose a kicker";
  return (
    <div className="kick-aim" role="status">
      <MoveHint>{selected ? "Choose a square in their half" : initial}</MoveHint>
    </div>
  );
}

function MoveHint({ children }: { children: ReactNode }) {
  return (
    <div
      data-testid="move-hint"
      className="hud-slab whitespace-nowrap px-3.5 py-2 font-hud-label text-hud-sm font-bold uppercase tracking-[0.08em] text-hud-gold pointer-events-none"
    >
      {children}
    </div>
  );
}

const NOTICE_MS = 2500;
const IN_DICE_BOX =
  /^(?:Action Declared:|Armour Roll for|Armour Holds|ARMOUR BROKEN|Injury Roll for|STUNNED!|KNOCKED OUT!|CASUALTY!|(?:Catch|Pickup) (?:Test:|Successful!|Failed!)|Accurate Pass!|Ball secured!|Failed to secure the ball!)| (?:lands safely|throws .+)!$/;

export function PhoneNotice({ eventBus }: { eventBus: IEventBus }) {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );
  useEventBus(eventBus, GameEventNames.UI_Notification, (notice) => {
    if (IN_DICE_BOX.test(notice)) return;
    void DiceWatch.shared(eventBus).landed().then(() => {
      setText(notice);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setText(null);
      }, NOTICE_MS);
    });
  });
  if (!text) return null;
  return (
    <PitchNotice role="status" tone="gold" data-testid="phone-notice">
      {text}
    </PitchNotice>
  );
}

interface MovePlanBarViewProps {
  selected: Player | null;
  activeTeamId: string | null;
}
function MovePlanBarView({ selected, activeTeamId }: MovePlanBarViewProps) {
  return (
    <MoveHint>
      {selected?.teamId === activeTeamId
        ? "Tap a square or drag a route"
        : "Your turn · tap a player"}
    </MoveHint>
  );
}
