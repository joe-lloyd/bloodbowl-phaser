import { GameEventNames, type RefereeCallStep } from "../../types/events";
import { type FlowContext } from "../core/GameFlowManager";
import { type Player } from "../../types/Player";
import { TeamSpecialRule } from "../../types/Team";
import { hasTeamSpecialRule } from "../rules/teamAllegiance";
import { movePlayerToBox } from "../rules/playerLocation";
import { payBribe, wantsToBribe } from "../inducements/bribes";
import {
  awaitPresentation,
  nextPresentationId,
} from "../core/presentationGate";

export const ARGUE_DECISION = "Argue the Call";

const SCENE_TIMEOUT_MS = 10_000;

export type SendOffResult = "swayed" | "bribed" | "sent-off";

type Accused = Pick<RefereeCallStep, "playerId" | "teamId" | "cause">;

type Scene = RefereeCallStep extends infer Step
  ? Step extends RefereeCallStep
    ? Omit<Step, keyof Accused | "presentationId">
    : never
  : never;

type Show = (scene: Scene) => Promise<void>;

function showOn(context: FlowContext, accused: Accused): Show {
  return (scene) => {
    const presentationId = nextPresentationId("referee-call");
    const shown = awaitPresentation(
      context.eventBus,
      context.delay,
      presentationId,
      SCENE_TIMEOUT_MS
    );
    context.eventBus.emit(GameEventNames.RefereeCall, {
      ...accused,
      ...scene,
      presentationId,
    });
    return shown;
  };
}

export async function resolveSendOff(
  context: FlowContext,
  player: Player,
  cause: RefereeCallStep["cause"]
): Promise<SendOffResult> {
  const show = showOn(context, {
    playerId: player.id,
    teamId: player.teamId,
    cause,
  });
  await show({ step: "called" });
  const result = (await argueTheCall(context, player, show))
    ? "swayed"
    : await tryBribe(context, player, show);

  if (result === "sent-off") {
    movePlayerToBox(player, { box: "sent-off" }, context.eventBus);
    context.eventBus.emit(
      GameEventNames.UI_Notification,
      `${player.playerName} is removed from the pitch.`
    );
  }
  await show({ step: "outcome", result });
  return result;
}

async function argueTheCall(
  context: FlowContext,
  player: Player,
  show: Show
): Promise<boolean> {
  const { eventBus, gameService } = context;
  const answer = await gameService.getDecisionService().request({
    type: "reaction",
    playerId: player.id,
    chooserTeamId: player.teamId,
    skill: ARGUE_DECISION,
    prompt: `${player.playerName} is being Sent-off. Argue the Call? A 5+ changes the referee's mind.`,
  });
  if (!("accept" in answer) || !answer.accept) return false;

  eventBus.emit(GameEventNames.UI_Notification, "Coach is Arguing the Call...");
  await show({ step: "arguing" });
  const { rolls, finalRoll } = rollArgument(context, player);
  const swayed =
    gameService.getFoulController().resolveArgueTheCall(finalRoll) ===
    "swayed";
  eventBus.emit(
    GameEventNames.UI_Notification,
    swayed
      ? "Referee is swayed! Player returns to their square."
      : "Referee ignores the argument."
  );
  await show({ step: "argued", rolls, swayed });
  return swayed;
}

async function tryBribe(
  { eventBus, gameService }: FlowContext,
  player: Player,
  show: Show
): Promise<"bribed" | "sent-off"> {
  if (!(await wantsToBribe(gameService, player))) return "sent-off";
  await show({ step: "bribing" });
  const bribe = payBribe(gameService, eventBus, player);
  await show({ step: "bribed", ...bribe });
  return bribe.works ? "bribed" : "sent-off";
}

function rollArgument(
  context: FlowContext,
  player: Player
): { rolls: number[]; finalRoll: number } {
  const gameService = context.gameService;
  const diceController = gameService.getDiceController();
  const teamId = player.teamId;

  const firstRoll = diceController.rollD6("Argue the Call", teamId);
  const state = gameService.getState();
  const team = gameService.getTeam(teamId);
  if (
    firstRoll === 1 &&
    team &&
    hasTeamSpecialRule(team, TeamSpecialRule.BRIBERY_AND_CORRUPTION) &&
    !state.briberyRerollsUsed?.includes(teamId)
  ) {
    state.briberyRerollsUsed = [...(state.briberyRerollsUsed ?? []), teamId];
    context.eventBus.emit(GameEventNames.SkillTriggered, {
      playerId: player.id,
      skill: TeamSpecialRule.BRIBERY_AND_CORRUPTION,
      effect: "Bribery and Corruption: re-roll the Argue the Call 1",
    });
    const reroll = diceController.rollD6("Argue the Call (re-roll)", teamId);
    context.eventBus.emit(GameEventNames.RerollUsed, {
      playerId: player.id,
      source: "skill",
      skill: TeamSpecialRule.BRIBERY_AND_CORRUPTION,
      rollKind: "argue-the-call",
      before: firstRoll,
      after: reroll,
    });
    return { rolls: [firstRoll, reroll], finalRoll: reroll };
  }
  return { rolls: [firstRoll], finalRoll: firstRoll };
}
