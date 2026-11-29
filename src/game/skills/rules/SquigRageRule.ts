import { PlayerStatus, type Player } from "../../../types/Player";
import { SkillType, hasSkill } from "../../../types/Skills";
import { chebyshev } from "../../rules/chebyshev";
import { type SkillRule } from "../SkillRule";

function restrainingHerder(
  player: Player,
  teammates: Player[]
): Player | undefined {
  const square = player.gridPosition;
  if (square === undefined) return undefined;
  return teammates.find(
    (mate) =>
      mate.id !== player.id &&
      mate.status === PlayerStatus.ACTIVE &&
      mate.gridPosition !== undefined &&
      chebyshev(square, mate.gridPosition) <= 3 &&
      hasSkill(mate.skills, SkillType.SQUIG_RESTRAINT)
  );
}

export function restrainedByHerder(
  player: Player,
  teammates: Player[]
): boolean {
  return restrainingHerder(player, teammates) !== undefined;
}

export const SquigRageRule: SkillRule = {
  onActivationDeclared({ teammates, gates, triggers }, squig) {
    const herder = restrainingHerder(squig, teammates);
    if (herder) {
      triggers.push({
        playerId: herder.id,
        skill: SkillType.SQUIG_RESTRAINT,
        effect: `Squig Restraint: ${herder.playerName} keeps ${squig.playerName} from raging`,
      });
      return;
    }
    gates.push({
      skill: SkillType.SQUIG_RAGE,
      target: 3,
      modifier: 0,
      onFail: { kind: "squigRage" },
    });
  },
};
