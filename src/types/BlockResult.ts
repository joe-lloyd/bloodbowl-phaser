export type BlockResultType =
  | "both-down"
  | "skull"
  | "push"
  | "pow"
  | "pow-dodge";

export interface BlockResult {
  type: BlockResultType;
  icon: string;
  label: string;
}

export function blockResult(type: BlockResultType): BlockResult {
  const iconMap: Record<BlockResultType, string> = {
    "both-down": "/assets/dice/block_dice_both_down_1765911752228.png",
    skull: "/assets/dice/block_dice_skull_1765911765691.png",
    push: "/assets/dice/block_dice_push_1765911780125.png",
    pow: "/assets/dice/block_dice_pow_1765911794882.png",
    "pow-dodge": "/assets/dice/block_dice_pow_dodge_1765911812595.png",
  };

  const labelMap: Record<BlockResultType, string> = {
    "both-down": "Both Down",
    skull: "Attacker Down",
    push: "Push",
    pow: "POW!",
    "pow-dodge": "POW!/Dodge",
  };

  return {
    type,
    icon: iconMap[type],
    label: labelMap[type],
  };
}
