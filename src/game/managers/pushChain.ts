import { type BallId } from "../rules/balls";
import { type BlockResultType } from "../../services/BlockResolutionService";

export interface Square {
  x: number;
  y: number;
}

export interface PushLink {
  playerId: string;
  from: Square;
  to: Square | null;
  pit?: Square;
}

export type AfterPush = "down" | "standing" | "frenzy";

export interface PushChain {
  attackerId: string;
  resultType: BlockResultType;

  knockDownDefender?: boolean;

  preventFollowUp?: boolean;

  stripBall?: boolean;

  eyeGouge?: boolean;

  grabPush?: boolean;

  sideStepPush?: boolean;

  blockerIgnoresReactions?: boolean;

  forceFollowUp?: boolean;

  frenzy?: boolean;
  links: PushLink[];
}

export interface ChainLanding {
  pushedBy: string;
  fellThrough: Set<string>;
  landedOnLooseBall: Set<string>;
  strayBall: BallId | undefined;
}

export const SECOND_BALL: BallId = 1;

export const isPow = (resultType: string): boolean =>
  resultType === "pow" || resultType === "pow-dodge";

export interface PushedTarget {
  first: PushLink;
  to: Square;
  knockDownDefender: boolean;
  landing: ChainLanding;
}

export function afterPush(chain: PushChain): AfterPush {
  if (chain.links.length > 0) return "standing";
  if (chain.knockDownDefender ?? isPow(chain.resultType)) return "down";
  return chain.frenzy ? "frenzy" : "standing";
}

export type FollowUpStep = "asked" | "forced" | "none";

export function followUpStep(chain: PushChain, followUp: boolean): FollowUpStep {
  if (chain.preventFollowUp) return "none";
  if (chain.forceFollowUp) return "forced";
  return followUp ? "none" : "asked";
}

export interface HeldPush {
  step: FollowUpStep;
  steps: (() => void)[];
}

export interface LandedPush {
  to: Square;
  carriedBall: boolean;
  onLooseBall: boolean;
  falls: boolean;
  resting: BallId | undefined;
}
