import { isOpenPushSquare } from "../game/rules/pitchSquares";

import { blockResult, type BlockResult, type BlockResultType } from "../types/BlockResult";
export type { BlockResult, BlockResultType } from "../types/BlockResult";

export interface BlockRollData {
  shownAgain?: true;
  attackerId: string;
  defenderId: string;
  numDice: number;
  isAttackerChoice: boolean;
  results: BlockResult[];
  selectedResult?: BlockResult;
  choiceStage?: "attacker-reroll" | "pick";

  teamRerollAvailable?: boolean;

  proAvailable?: boolean;

  brawlerAvailable?: boolean;

  veteranRerollAvailable?: boolean;
}

export class BlockResolutionService {
  private static readonly BLOCK_DICE_FACES: BlockResultType[] = [
    "skull",
    "both-down",
    "push",
    "push",
    "pow",
    "pow-dodge",
  ];

  public static mapRollToResult(roll: number): BlockResult {
    return blockResult(this.faceForRoll(roll));
  }

  private static faceForRoll(roll: number): BlockResultType {
    const face = this.BLOCK_DICE_FACES[roll - 1];
    if (!face) throw new Error(`No block dice face for roll ${String(roll)}`);
    return face;
  }

  private pushCandidates(
    attackerPos: { x: number; y: number },
    defenderPos: { x: number; y: number }
  ): { x: number; y: number }[] {
    const dx = Math.sign(defenderPos.x - attackerPos.x);
    const dy = Math.sign(defenderPos.y - attackerPos.y);

    if (dx !== 0 && dy !== 0) {
      return [
        { x: defenderPos.x + dx, y: defenderPos.y + dy },
        { x: defenderPos.x + dx, y: defenderPos.y },
        { x: defenderPos.x, y: defenderPos.y + dy },
      ];
    }
    if (dx !== 0) {
      return [
        { x: defenderPos.x + dx, y: defenderPos.y },
        { x: defenderPos.x + dx, y: defenderPos.y + 1 },
        { x: defenderPos.x + dx, y: defenderPos.y - 1 },
      ];
    }

    return [
      { x: defenderPos.x, y: defenderPos.y + dy },
      { x: defenderPos.x + 1, y: defenderPos.y + dy },
      { x: defenderPos.x - 1, y: defenderPos.y + dy },
    ];
  }

  public getPushOptions(
    attackerPos: { x: number; y: number },
    defenderPos: { x: number; y: number },
    isOccupied: (x: number, y: number) => boolean
  ): {
    options: { x: number; y: number }[];
    tier: "open" | "chain" | "crowd";
  } {
    const raw = this.pushCandidates(attackerPos, defenderPos);
    const candidates = raw.filter((p) => isOpenPushSquare(defenderPos, p));

    const unoccupied = candidates.filter((p) => !isOccupied(p.x, p.y));
    if (unoccupied.length > 0) return { options: unoccupied, tier: "open" };

    const edges = raw.filter((p) => !isOpenPushSquare(defenderPos, p));
    if (edges.length > 0) return { options: edges, tier: "crowd" };

    return {
      options: candidates.filter((p) => isOccupied(p.x, p.y)),
      tier: "chain",
    };
  }

  public getGrabPushOptions(
    pushedPos: { x: number; y: number },
    isOccupied: (x: number, y: number) => boolean
  ): { x: number; y: number }[] {
    const squares: { x: number; y: number }[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const pos = { x: pushedPos.x + dx, y: pushedPos.y + dy };
        if (isOpenPushSquare(pushedPos, pos) && !isOccupied(pos.x, pos.y))
          squares.push(pos);
      }
    }
    return squares;
  }

  public sideStepChangesPush(
    pusherPos: { x: number; y: number },
    pushedPos: { x: number; y: number },
    isOccupied: (x: number, y: number) => boolean
  ): boolean {
    const open = this.getGrabPushOptions(pushedPos, isOccupied);
    if (open.length !== 1) return open.length > 1;
    return this.getPushOptions(pusherPos, pushedPos, isOccupied).tier !== "open";
  }

  public allowsFollowUp(resultType: BlockResultType): boolean {
    return (
      resultType === "pow" ||
      resultType === "pow-dodge" ||
      resultType === "push"
    );
  }
}
