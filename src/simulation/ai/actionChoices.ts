import { GameConfig } from "../../config/GameConfig";
import { interceptNeed } from "../../game/rules/rollPreview";
import { type Candidate } from "../candidates";
import { type Context } from "./activationContext";
import { d6 } from "./chance";
import { type PendingOf, best } from "./decisionPicks";
import { foulOdds, foulValue } from "./foulActivations";
import { reachesGoal } from "./latePlans";
import { type Valuer } from "./playerWorth";

export function interceptionChoice(
  { board, w }: Valuer,
  pending: PendingOf<"interception">,
  candidates: readonly Candidate[]
): number | null {
  const ourTurnComes =
    board.gs.getTurnNumber(board.us) < GameConfig.TURNS_PER_HALF;
  const modifiers = new Map(
    pending.candidates.map((offer) => [offer.playerId, offer.modifier])
  );
  return best(candidates, (c) => {
    const command = c.commands[0];
    if (command.type !== "choose-interception") return;
    const player = board.ours.find((p) => p.id === command.playerId);
    const modifier = modifiers.get(command.playerId ?? "");
    if (!player || modifier === undefined) return 0;
    const scores = ourTurnComes ? reachesGoal(board, player) : 0;
    return (
      d6(interceptNeed(player, modifier)) *
      (w.ballLoss + scores * w.stopScore * w.touchdown)
    );
  });
}

export function foulAssistChoice(
  c: Context,
  pending: PendingOf<"foul-assists">,
  candidates: readonly Candidate[]
): number | null {
  const fouler = c.board.ours.find((p) => p.id === pending.playerId);
  const target = c.board.theirs.find((p) => p.id === pending.targetId);
  if (!fouler || !target) return null;
  return best(candidates, (option) => {
    const command = option.commands[0];
    if (command.type !== "choose-foul-assists") return;
    const odds = foulOdds(fouler, target, {
      modifier: command.count - pending.defensive,
      none: false,
    });
    return foulValue({ c, fouler, target }, odds);
  });
}
