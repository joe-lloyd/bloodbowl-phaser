import { type FlowContext } from "../core/GameFlowManager";
import { GameEventNames } from "../../types/events";
import { type Player } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { chebyshev } from "../rules/chebyshev";
import { isOnPitch } from "../rules/pitchSquares";
import { scatterPath } from "../rules/scatter";

interface Square {
  x: number;
  y: number;
}

interface TeamMateThrow {
  thrower: Player;
  teammate: Player;
  aim: Square;
  superbThrow: boolean;
}

const TEAM_MATE_SCATTERS = 3;
const BULLSEYE_SCATTERS = 2;

function missDescription(aim: Square, landing: Square): string {
  if (!isOnPitch(landing)) return "flies off the pitch";
  const miss = chebyshev(aim, landing);
  if (miss === 0) return "lands on the target";
  return `lands ${String(miss)} ${miss === 1 ? "square" : "squares"} from the target`;
}

async function bullseyeReroll(
  { gameService, eventBus }: FlowContext,
  { thrower, teammate, aim }: TeamMateThrow,
  rolled: number[]
): Promise<number[]> {
  const path = scatterPath(aim, rolled);
  const landing = path.at(-1) ?? aim;
  for (const [step] of path.entries()) {
    const answer = await gameService.getDecisionService().request({
      type: "reaction",
      playerId: thrower.id,
      chooserTeamId: thrower.teamId,
      skill: SkillType.BULLSEYE,
      prompt: `${teammate.playerName} ${missDescription(aim, landing)}. Re-roll scatter ${String(step + 1)} of ${String(rolled.length)}?`,
      square: landing,
      scatter: { aim, directions: rolled, step },
    });
    if (!("accept" in answer) || !answer.accept) continue;
    const reroll = gameService
      .getDiceController()
      .rollD8("Bullseye Scatter Re-roll");
    eventBus.emit(GameEventNames.SkillTriggered, {
      playerId: thrower.id,
      skill: SkillType.BULLSEYE,
      effect: `Bullseye: re-rolls scatter ${String(step + 1)}`,
    });
    return rolled.map((direction, index) =>
      index === step ? reroll : direction
    );
  }
  return rolled;
}

export async function teamMateScatter(
  context: FlowContext,
  launch: TeamMateThrow
): Promise<number[]> {
  const { thrower, superbThrow } = launch;
  const bullseye = hasSkill(thrower.skills, SkillType.BULLSEYE);
  const tighter = bullseye && superbThrow;
  if (tighter) {
    context.eventBus.emit(GameEventNames.SkillTriggered, {
      playerId: thrower.id,
      skill: SkillType.BULLSEYE,
      effect: `Bullseye: a Superb Throw scatters ${String(BULLSEYE_SCATTERS)} instead of ${String(TEAM_MATE_SCATTERS)}`,
    });
  }
  const rolled = context.gameService
    .getDiceController()
    .rollMultipleD8(
      "Team-mate Scatter",
      tighter ? BULLSEYE_SCATTERS : TEAM_MATE_SCATTERS
    );
  return bullseye ? bullseyeReroll(context, launch, rolled) : rolled;
}
