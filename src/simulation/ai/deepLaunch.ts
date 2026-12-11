import { SkillType, hasSkill } from "../../types/Skills";
import {
  isRightStuffEligible,
  teamMateModes,
} from "../../game/rules/throwTeammate";
import { weatherEffects } from "../../game/rules/weather";
import {
  type FieldPlayer as Player,
  distance,
  standing,
  toGoal,
} from "./board";
import { type Chance, d6 } from "./chance";
import type { Side } from "./deepMoves";
import { accuracyCounts, throwReach } from "./teammateActivations";

const SHORT_THROW = -1;

function flight(side: Side, thrower: Player): Chance {
  const { carrier, board } = side;
  const modifier =
    SHORT_THROW +
    weatherEffects(board.weather).passingAbility +
    (hasSkill(thrower.skills, SkillType.STRONG_ARM) ? 1 : 0);
  const [superb, fumble] = accuracyCounts(thrower.stats.PA, modifier, "throw");
  const subpar = 6 - superb - fumble;
  return (
    (superb * d6(carrier.stats.AG) + subpar * d6(carrier.stats.AG + 1)) / 6
  );
}

const throws = (side: Side, thrower: Player) =>
  thrower.id !== side.carrier.id &&
  standing(thrower) &&
  teamMateModes(thrower).length > 0 &&
  distance(thrower.gridPosition, side.carrier.gridPosition) - 1 <=
    thrower.stats.MA;

export function launchOdds(
  side: Side,
  landed: (squares: number) => Chance
): Chance {
  const { carrier, board } = side;
  if (!isRightStuffEligible(carrier)) return 0;
  const left =
    toGoal(board, carrier.gridPosition, side.team) - throwReach(carrier);
  const run = landed(Math.max(0, left));
  if (run === 0) return 0;
  let best = 0;
  for (const thrower of side.own)
    if (throws(side, thrower)) best = Math.max(best, flight(side, thrower));
  return best * run;
}
