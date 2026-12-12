import { type SoundName } from "./catalog";

export const BINDING_LABELS: Record<SoundName, string[]> = {
  select: ["PlayerSelected"],
  step: ["PlayerMoved", "PlayerPlaced", "PlayerStoodUp"],
  turn: ["TurnStarted"],
  skill: ["SkillTriggered"],
  reroll: ["RerollUsed"],
  invalid: ["PlacementInvalid", "Skill failed"],
  diceRoll: ["DiceRoll"],
  blockImpact: ["BlockResultChosen", "PlayerPushedIntoWall"],
  pushback: ["PlayerPushedIntoCrowd"],
  knockdown: ["PlayerKnockedDown", "BombExploded"],
  kickoff: ["BallKicked"],
  ballBounce: ["BallScattered", "BallHitWall"],
  catch: ["CatchSucceeded", "BallPickup", "PassIntercepted"],
  fumble: ["CatchFailed", "BallPickup (failed)", "PassFumbled"],
  pass: ["PassAttempted", "Jump", "Throw teammate"],
  turnoverWhistle: ["Turnover"],
  touchdown: ["Touchdown"],
  koInjury: [
    "PlayerStatusChanged (KO/Injured)",
    "PlayerCasualtyInflicted (non-foul)",
  ],
  foul: ["PlayerCasualtyInflicted (special)"],
  sendOff: ["PlayerStatusChanged (Removed)"],
  endOfHalf: ["DriveEnded (halftime)", "PhaseChanged (Game Over)"],
};
