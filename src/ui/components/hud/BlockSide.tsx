import type {
  BlockResultType,
  BlockRollData,
} from "../../../services/BlockResolutionService";
import type { Player } from "../../../types/Player";
import { hasSkill, SkillType } from "../../../types/Skills";

interface BlockSideProps {
  side: "Attacker" | "Defender";
  strength: number;
  player: Player | undefined;
  opponent: Player | undefined;
  roll: BlockRollData | null;
  chosen: string | null;
}

function relevantSkills({
  player,
  opponent,
  roll,
  side,
  chosen,
}: BlockSideProps) {
  if (!player || !roll) return [];
  const owned = player.skills;
  const { results } = roll;
  const skills: { name: string; active: boolean }[] = [];
  function include(name: SkillType, ...faces: BlockResultType[]) {
    if (!hasSkill(owned, name)) return;
    if (results.every(({ type }) => !faces.includes(type))) return;
    skills.push({
      name,
      active: !chosen || faces.some((type) => type === chosen),
    });
  }
  include(SkillType.BLOCK, "both-down");
  include(SkillType.WRESTLE, "both-down");
  if (side === "Defender") {
    include(SkillType.DODGE, "pow-dodge");
    include(SkillType.STAND_FIRM, "push", "pow", "pow-dodge");
    include(SkillType.SIDESTEP, "push", "pow", "pow-dodge");
  } else if (opponent && hasSkill(opponent.skills, SkillType.DODGE)) {
    include(SkillType.TACKLE, "pow-dodge");
  }
  return skills;
}

export function BlockSide(props: BlockSideProps) {
  const { side, strength, chosen } = props;
  const attacker = side === "Attacker";
  const border = attacker ? "border-hud-good/30" : "border-hud-bad/30";
  return (
    <div
      className={`flex min-w-0 flex-1 flex-col justify-between gap-1 rounded-hud border bg-black/35 p-1 ${border}`}
    >
      <div className="flex items-center justify-center gap-2 leading-none">
        <span className="hud-label">{side}</span>
        <span
          className={`font-hud-display text-hud-2xl ${attacker ? "text-hud-good" : "text-hud-bad"}`}
        >
          {strength}
        </span>
      </div>
      {relevantSkills(props).map(({ name, active }) => (
        <span
          key={name}
          data-block-skill={side}
          data-active={active}
          className={`block-skill ${chosen ? "resolved" : ""}`}
        >
          {name}
        </span>
      ))}
    </div>
  );
}
