import type { EvaluationWeights } from "../../src/simulation/ai/evaluate";

interface FeatureInfo {
  label: string;
  description: string;
}

export const FEATURE_INFO: Record<keyof EvaluationWeights, FeatureInfo> = {
  bias: {
    label: "Starting score",
    description: "Added to every position before anything is counted.",
  },
  half2: {
    label: "Second half",
    description: "Counts 1 in the second half.",
  },
  turns: {
    label: "Turns left",
    description: "The share of the half's turns still to play.",
  },
  lead: {
    label: "Lead",
    description:
      "Our touchdown lead. It is also added once on its own, so a touchdown always counts.",
  },
  ours: {
    label: "We hold the ball",
    description: "Counts 1 when one of our players carries the ball.",
  },
  oursTurns: {
    label: "Our ball, turns left",
    description: "The turns left in the half while we carry the ball.",
  },
  oursToGoal: {
    label: "Our carrier's distance",
    description: "How far our carrier is from scoring.",
  },
  oursMarks: {
    label: "Our carrier marked",
    description: "Opposing tackle zones on our carrier.",
  },
  oursCorners: {
    label: "Our cage corners",
    description: "Standing team-mates on our carrier's corners.",
  },
  oursInReach: {
    label: "Our carrier in reach",
    description:
      "Counts 1 when our carrier is within Movement plus two rushes of the end zone.",
  },
  theirs: {
    label: "They hold the ball",
    description: "Counts 1 when an opponent carries the ball.",
  },
  theirsTurns: {
    label: "Their ball, turns left",
    description: "The turns left in the half while they carry the ball.",
  },
  theirsToGoal: {
    label: "Their carrier's distance",
    description: "How far their carrier is from scoring.",
  },
  theirsMarkers: {
    label: "Their carrier marked",
    description: "Our standing players next to their carrier.",
  },
  theirsInReach: {
    label: "Their carrier in reach",
    description:
      "Counts 1 when their carrier is within Movement plus two rushes of our end zone.",
  },
  loose: {
    label: "Loose ball",
    description: "Counts 1 for each ball on the ground.",
  },
  looseNearer: {
    label: "Nearer the loose ball",
    description:
      "How much nearer our closest standing player is to a loose ball than theirs.",
  },
  standingOurs: {
    label: "Our players standing",
    description: "Our players on their feet.",
  },
  standingTheirs: {
    label: "Their players standing",
    description: "Their players on their feet, averaged over the rivals.",
  },
  outOurs: {
    label: "Our players out",
    description: "Our players knocked out, injured or dead.",
  },
  outTheirs: {
    label: "Their players out",
    description: "Their players knocked out, injured or dead.",
  },
  rerollsOurs: {
    label: "Our re-rolls",
    description: "Team re-rolls we have left.",
  },
  rerollsTheirs: {
    label: "Their re-rolls",
    description: "Team re-rolls they have left.",
  },
  leaderGap: {
    label: "Behind the leader",
    description:
      "In matches of more than two teams, our touchdowns behind the leading team.",
  },
  centre: {
    label: "Hold the centre",
    description:
      "In matches of more than two teams, our players near the centre against the rivals' average.",
  },
  oursAtEnd: {
    label: "Our ball, last turn spent",
    description:
      "Counts 1 when we carry the ball and our last turn of the half is spent.",
  },
  oursInReachAtEnd: {
    label: "Our carrier in reach, last turn spent",
    description:
      "Counts 1 when our carrier is in reach of the end zone and our last turn of the half is spent.",
  },
  oursToGoalAtEnd: {
    label: "Our carrier's distance, last turn spent",
    description:
      "How far our carrier is from scoring once our last turn of the half is spent.",
  },
  goneOurs: {
    label: "Our players gone",
    description:
      "Each of our players out, by value per 100,000, times the halves he will miss: the rest of this half, plus the second half for a casualty or a knocked-out player who stays out.",
  },
  goneTheirs: {
    label: "Their players gone",
    description: "The same for their players, averaged over the rivals.",
  },
  driveOver: {
    label: "Drive over",
    description:
      "Counts 1 once the drive has ended, after a touchdown or at the half end.",
  },
  ballToGoal: {
    label: "Ball's distance",
    description: "How far the ball is from the end zone we attack, whoever has it.",
  },
  oursHit: {
    label: "Best hit on our carrier",
    description:
      "The chance that the opponent best placed to do it knocks our carrier down next turn.",
  },
  oursReachers: {
    label: "Opponents who can reach our carrier",
    description: "How many opponents can get to our carrier next turn, divided by four.",
  },
  oursCanMake: {
    label: "Our carrier has time to score",
    description:
      "Counts 1 when our carrier can run to the end zone in the turns left in the half.",
  },
  oursDodge: {
    label: "Our carrier has Dodge",
    description: "Counts 1 when our carrier has the Dodge skill.",
  },
  oursNear: {
    label: "Team-mates near our carrier",
    description: "Our standing players within three squares of our carrier.",
  },
  oursAhead: {
    label: "Opponents in our carrier's way",
    description:
      "Standing opponents between our carrier and the end zone, within three rows of our carrier.",
  },
  theirsGoalside: {
    label: "Our players behind their carrier",
    description: "Our standing players between their carrier and our end zone.",
  },
  theirsProne: {
    label: "Their players knocked down",
    description: "Opponents lying prone on the pitch.",
  },
  looseOurs: {
    label: "Our players beside the loose ball",
    description: "Our standing players next to a loose ball, up to three.",
  },
  looseTheyScore: {
    label: "They can score with the loose ball",
    description:
      "Counts 1 when an opponent can reach the loose ball and run it in next turn.",
  },
  looseWeScore: {
    label: "We can score with the loose ball",
    description:
      "Counts 1 when one of our players can reach the loose ball and run it in next turn.",
  },
  looseCloser: {
    label: "Head start on the loose ball",
    description:
      "How much closer our nearest player who can carry is to the loose ball than theirs.",
  },
  meanGap: {
    label: "Points over the average rival",
    description: "In Deathbowl, our points minus the rivals' average, in touchdowns of ten points.",
  },
};
