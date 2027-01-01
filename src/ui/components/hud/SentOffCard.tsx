import type React from "react";
import { useState } from "react";
import type { EventBus } from "../../../services/EventBus";
import { MatchRegistry } from "../../../services/MatchServices";
import { BRIBE_DECISION, bribesLeft } from "../../../game/inducements/bribes";
import { ARGUE_DECISION } from "../../../game/operations/refereeCall";
import { GameEventNames, type RefereeCallStep } from "../../../types/events";
import { useEventBus } from "../../hooks/useEventBus";
import { useLandedDecision } from "../../hooks/useDecisionRequest";
import {
  DialogActions,
  DialogShell,
  HudButton,
} from "../componentWarehouse/HudKit";
import { DecisionTeam } from "./DecisionTeam";
import { argueQuestion, bribeQuestion } from "./sentOffText";

const QUESTIONS: ReadonlySet<string> = new Set([ARGUE_DECISION, BRIBE_DECISION]);

export const SentOffCard: React.FC<{ eventBus: EventBus }> = ({ eventBus }) => {
  const [cause, setCause] = useState<RefereeCallStep["cause"]>("foul");
  useEventBus(eventBus, GameEventNames.RefereeCall, (step) => {
    setCause(step.cause);
  });
  const { request, answer: settle } = useLandedDecision(eventBus, {
    type: "reaction",
    accepts: ({ skill }) => QUESTIONS.has(skill),
  });
  if (!request || !MatchRegistry.isInitialized()) return null;

  const { gameService } = MatchRegistry.getInstance();
  const name =
    gameService.getPlayerById(request.playerId)?.playerName ?? "The player";
  const question =
    request.skill === ARGUE_DECISION
      ? argueQuestion(name, cause)
      : bribeQuestion(name, cause, bribesLeft(gameService.getState(), request.chooserTeamId));
  const answer = (accept: boolean) => {
    settle(() => {
      eventBus.emit(GameEventNames.UI_ReactionResponse, { accept });
    });
  };

  return (
    <DialogShell
      className="match-choice"
      testId="sent-off-card"
      placement="dock"
      tone="blood"
      eyebrow={<DecisionTeam teamId={request.chooserTeamId} />}
      title={question.title}
      actions={
        <DialogActions>
          <HudButton
            data-testid="sent-off-no"
            variant="ghost"
            hotkey="n"
            onClick={() => {
              answer(false);
            }}
          >
            {question.no}
          </HudButton>
          <HudButton
            data-testid="sent-off-yes"
            variant="primary"
            hotkey="y"
            onClick={() => {
              answer(true);
            }}
          >
            {question.yes}
          </HudButton>
        </DialogActions>
      }
    >
      <p>{question.text}</p>
    </DialogShell>
  );
};
