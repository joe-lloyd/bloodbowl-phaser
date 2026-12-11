import type { Weights } from "../../src/simulation/ai/weights";

export const GROUPS = {
  scoring: {
    title: "Scoring and moving the ball",
    summary: "How hard the carrier pushes for the end zone.",
  },
  carrier: {
    title: "Keeping the carrier safe",
    summary: "Cages, sidelines and where the carrier stops.",
  },
  ball: {
    title: "Getting the ball and getting open",
    summary: "Pick-ups, receivers, deep runners and team-mate throws.",
  },
  hitting: {
    title: "Hitting and hurting players",
    summary: "How much it wants to knock players down and injure them.",
  },
  fouling: {
    title: "Fouling",
    summary: "What a foul is worth and what being sent off costs.",
  },
  defence: {
    title: "Defending against their carrier",
    summary: "Marking, screening and chasing a loose ball.",
  },
  risk: {
    title: "Risk and caution",
    summary: "How much dice risk it takes and what a failure costs.",
  },
  kicking: {
    title: "Kicking off",
    summary: "Where it aims the kick.",
  },
} as const;

type GroupId = keyof typeof GROUPS;

interface WeightInfo {
  label: string;
  group: GroupId;
  description: string;
}

export const WEIGHT_INFO: Record<keyof Weights, WeightInfo> = {
  touchdown: {
    label: "Touchdown",
    group: "scoring",
    description:
      "Points a touchdown is worth. Every other value is measured against it, so it stays fixed.",
  },
  safeScore: {
    label: "Safe score chance",
    group: "scoring",
    description:
      "Lowest chance a scoring run, pass or hand-off needs to count as safe. Below it the play is ranked as a gamble, and a carrier below it calls for a deep receiver.",
  },
  advance: {
    label: "Forward progress",
    group: "scoring",
    description:
      "Worth of each square the carrier gains toward the end zone, scaled up for slow teams. Higher makes carriers run forward harder.",
  },
  carrierPace: {
    label: "Faster carrier",
    group: "scoring",
    description:
      "Worth of giving the ball to a faster team-mate, per square of extra speed and per turn left, up to three turns.",
  },
  sideways: {
    label: "Ball to open space",
    group: "scoring",
    description:
      "Worth of a pass or hand-off to a team-mate with fewer opponents around than the carrier, per opponent fewer.",
  },
  lateProgress: {
    label: "Late progress share",
    group: "scoring",
    description:
      "With one turn left in the half, the share of its usual worth a carrier move keeps when it still cannot score next turn.",
  },
  carrierMarked: {
    label: "Carrier marked",
    group: "carrier",
    description:
      "Cost for each opposing tackle zone on the square where the carrier stops. Higher keeps the carrier away from opponents.",
  },
  cageWalk: {
    label: "Count real threats",
    group: "carrier",
    description:
      "Above 0, the carrier's marking cost uses how likely opponents are to reach and hit it, instead of a plain count of tackle zones.",
  },
  carrierThreat: {
    label: "Carrier exposed",
    group: "carrier",
    description:
      "Cost for each opponent who could reach the carrier next turn, when fewer than three team-mates stand at the carrier's corners.",
  },
  sideline: {
    label: "Carrier on the sideline",
    group: "carrier",
    description:
      "Cost of the carrier stopping on the sideline, and a third of it one square in. Higher keeps the ball away from the crowd.",
  },
  wallSide: {
    label: "Carrier against a wall",
    group: "carrier",
    description:
      "On walled pitches, the cost of the carrier stopping against the wall.",
  },
  cageCorner: {
    label: "Cage corner",
    group: "carrier",
    description:
      "Worth of each team-mate on a corner next to the carrier, up to four, and of a player moving onto one.",
  },
  cageKeep: {
    label: "Close the cage",
    group: "carrier",
    description:
      "Extra worth of filling a cage corner after the carrier has moved this turn, so the cage closes where the carrier stopped.",
  },
  screen: {
    label: "Screen their carrier",
    group: "defence",
    description:
      "Worth of standing between their carrier and our end zone, half a point less for each square further back.",
  },
  pickupMin: {
    label: "Pick-up chance",
    group: "ball",
    description:
      "Lowest chance a pick-up or Secure the Ball needs to rank as a ball play rather than a gamble.",
  },
  pickup: {
    label: "Pick up the ball",
    group: "ball",
    description:
      "Worth of picking up a loose ball before its chance is applied, and of reaching the square where a kick will land.",
  },
  receiver: {
    label: "Receiver ahead",
    group: "ball",
    description:
      "Worth of a team-mate standing a few squares ahead of the carrier, ready for a hand-off or pass.",
  },
  deepThreat: {
    label: "Deep scoring threat",
    group: "ball",
    description:
      "Worth, in touchdowns, of each unit of scoring chance next turn that a receiver adds by standing on a square: the carrier or a thrower he hands off to passes, or the carrier hands off, he catches and runs in, beyond what the team's best other plan would score.",
  },
  deepMark: {
    label: "Deep receiver marked",
    group: "ball",
    description:
      "Chance that each opponent who can reach a player on his turn does so: it marks a deep receiver, who then catches and runs worse, or gets at our carrier.",
  },
  launch: {
    label: "Team-mate throw ready",
    group: "ball",
    description:
      "Worth of a thrower standing next to a Right Stuff carrier who could be thrown toward the end zone.",
  },
  park: {
    label: "Team-mate parked by a thrower",
    group: "ball",
    description:
      "Worth of a Right Stuff player ending the turn beside a thrower: most for Swoop, less for Lethal Flight, and more when the thrower is Really Stupid.",
  },
  setPiece: {
    label: "Spend Set Piece",
    group: "ball",
    description:
      "Cost of spending Set Piece, the once-a-match card that makes a pass and its catch succeed on a 2+. A pass uses the card only when the better odds are worth more than this.",
  },
  flank: {
    label: "Run the flank",
    group: "ball",
    description:
      "Worth of a runner going wide of a pressed carrier, per extra defender on the carrier's side. Off unless the flank game plan is picked.",
  },
  knockdown: {
    label: "Knock a player down",
    group: "hitting",
    description:
      "Base worth of knocking down an opponent who is not carrying the ball. The target's Strength is added to it.",
  },
  carrierKnockdown: {
    label: "Hit their carrier",
    group: "hitting",
    description:
      "Worth of knocking down their ball carrier, with a block, a blitz or a thrown team-mate landing on them.",
  },
  stopScore: {
    label: "Stop a score next turn",
    group: "hitting",
    description:
      "Share of a touchdown added to knocking down their carrier, times his chance to reach our end zone next turn.",
  },
  casualtyHit: {
    label: "Casualty",
    group: "hitting",
    description:
      "Worth of a casualty, times the chance a block or foul causes one. Brawlin' Brutes count it 2.25 times.",
  },
  cageBreak: {
    label: "Break their cage",
    group: "hitting",
    description: "Bonus for knocking down a player next to their carrier.",
  },
  targetStrength: {
    label: "Hit the strong ones",
    group: "hitting",
    description:
      "Bonus per point of the target's Strength, so of two equal hits it takes the stronger player off his feet.",
  },
  scorerDown: {
    label: "Knock down a scarce scorer",
    group: "hitting",
    description:
      "Worth of knocking down a player their team needs to score, scaled by how few others could carry the ball in his place. The last fast handler counts nearly in full, and one of five counts for little.",
  },
  scorerOut: {
    label: "Take a scarce scorer off the pitch",
    group: "hitting",
    description:
      "Worth of injuring or knocking out that same scarce scorer, times the chance a block or foul does it.",
  },
  scorerNearBall: {
    label: "Scorer next to a loose ball",
    group: "hitting",
    description:
      "Extra share of a scorer's worth when a loose ball is within his reach, as 0.5 means half as much again.",
  },
  stopperDown: {
    label: "Knock down a scarce stopper",
    group: "hitting",
    description:
      "While we hold the ball, worth of knocking down a fast, strong or tackling player their team needs to stop our carrier, scaled by how few others could do it.",
  },
  freeCarrier: {
    label: "Free our carrier",
    group: "hitting",
    description: "Bonus for knocking down an opponent next to our own carrier.",
  },
  lane: {
    label: "Clear a running lane",
    group: "hitting",
    description:
      "Bonus for knocking down an opponent in the path ahead of our carrier. Off.",
  },
  sureBlock: {
    label: "Safe block chance",
    group: "risk",
    description:
      "Chance of the attacker staying on their feet a block needs to count as safe rather than risky.",
  },
  sentOff: {
    label: "Sent off",
    group: "fouling",
    description:
      "Cost of the fouler being sent off, scaled by how much the fouler is worth against a lineman, squared.",
  },
  foulKnockOut: {
    label: "Foul knocks out",
    group: "fouling",
    description: "Worth of a foul knocking its target out.",
  },
  markCarrier: {
    label: "Mark their carrier",
    group: "defence",
    description:
      "Worth of standing next to their carrier, shared among our players already there.",
  },
  assist: {
    label: "Free assist",
    group: "defence",
    description:
      "Extra worth of a square next to their carrier that no other opponent marks, so the player there can assist a hit.",
  },
  chase: {
    label: "Chase a loose ball",
    group: "defence",
    description:
      "Worth of standing next to a loose ball or the square a kick will land on.",
  },
  safeMove: {
    label: "Safe move chance",
    group: "risk",
    description:
      "Chance below which a support move counts as risky. A risky plan loses a tie to a safe plan of the same value; no move is dropped for its odds.",
  },
  turnoverBase: {
    label: "Turnover",
    group: "risk",
    description:
      "Cost of what a fallen player leaves open: his tackle zone and his place around the ball. A turnover also costs the priced value of every activation still planned this turn.",
  },
  turnoverPerPlayer: {
    label: "Turnover per player left",
    group: "risk",
    description:
      "Kick-off blitz only: extra turnover cost for each team-mate who has not acted yet.",
  },
  turnoverRerolls: {
    label: "Turnover with few re-rolls",
    group: "risk",
    description:
      "Extra turnover cost when the team has fewer re-rolls left this half than turns. Off.",
  },
  turnoverCarrier: {
    label: "Turnover with the carrier exposed",
    group: "risk",
    description:
      "Extra turnover cost when our carrier is marked or short of a cage with opponents in reach. Off.",
  },
  keptBack: {
    label: "Act first to inform the rest",
    group: "risk",
    description:
      "Bonus per team-mate still to act when an action near the ball goes first: a block, a pick-up, a carrier move or a pass. Those players can react to how it turns out.",
  },
  turnoverMarker: {
    label: "Turnover by their carrier's marker",
    group: "risk",
    description:
      "Extra turnover cost when the player who falls is marking their ball carrier, who is then free.",
  },
  turnoverBehind: {
    label: "Turnover when behind",
    group: "risk",
    description:
      "Extra turnover cost for each touchdown we trail by, growing as the match runs out. Off.",
  },
  ballLoss: {
    label: "Lose the ball",
    group: "risk",
    description: "Cost of dropping or losing the ball, on top of the turnover.",
  },
  ownDown: {
    label: "Our player down",
    group: "risk",
    description:
      "Cost of one of our players ending on the ground. Late in a half it is scaled up for players worth more than 50,000.",
  },
  lossClock: {
    label: "Losses follow the clock",
    group: "risk",
    description:
      "How much losing one of our players falls as the match runs out. At 1 a casualty or sending-off costs its full price in the first turn, half by half-time and a twelfth in the last turn. At 0 the cost never changes.",
  },
  hitClock: {
    label: "Their losses follow the clock",
    group: "hitting",
    description:
      "How much hurting an opponent is worth less as the match runs out, on the same scale as our losses. Off.",
  },
  spareLoss: {
    label: "Spare players",
    group: "risk",
    description:
      "How much each player we have over the opponent, or short of a full pitch, changes what losing one of ours costs. Outnumbering makes a loss cheaper; being short makes it dearer.",
  },
  seasonInjury: {
    label: "Lasting injuries",
    group: "risk",
    description:
      "In matches where injuries last beyond the match, how many times more it costs to risk a player.",
  },
  hurtRate: {
    label: "Injury rate",
    group: "risk",
    description:
      "Chance per turn that one of our players is knocked out or hurt. It sets how much an Apothecary, potion or Sawbones is worth keeping for later.",
  },
  sendOffRate: {
    label: "Send-off rate",
    group: "risk",
    description:
      "Chance per turn that one of our players is sent off. It sets how much a Bribe is worth keeping for later.",
  },
  potionBoost: {
    label: "Potion boost",
    group: "risk",
    description:
      "How much a Superior Magic Potion's boost adds to a player, as a share of what he is worth for the rest of the match.",
  },
  turnoverRate: {
    label: "Turnover rate",
    group: "risk",
    description:
      "Chance per turn of a turnover. It prices the re-rolls from Sports Espionage and when to take them.",
  },
  carrierThreatRate: {
    label: "Carrier threat rate",
    group: "defence",
    description:
      "Chance per turn that their ball carrier comes within reach of a spell or a Banana Skin while threatening to score. It sets how long a wizard or a Banana Skin is kept for him.",
  },
  endInContact: {
    label: "End next to opponents",
    group: "risk",
    description:
      "Cost for each opposing tackle zone on the square where a support player stops.",
  },
  standUp: {
    label: "Stand up",
    group: "risk",
    description: "Worth of standing a player up who is lying down.",
  },
  kickDepth: {
    label: "Kick depth",
    group: "kicking",
    description: "How many squares from their goal line it aims the kick.",
  },
  kickWide: {
    label: "Kick wide",
    group: "kicking",
    description:
      "Above 0.5, it kicks away from the middle toward the side with fewer opponents. Otherwise it aims down the middle.",
  },
  lastTurnover: {
    label: "Last-turn turnover",
    group: "risk",
    description:
      "On the last turn of a half, the share of the usual turnover cost a receiver pays for a failed Rush or Dodge on his way into the end zone.",
  },
  lastSetup: {
    label: "Last-turn receiver",
    group: "ball",
    description:
      "With one turn left and a carrier who cannot score himself, the share of a touchdown a receiver earns for standing in or next to the end zone where next turn's pass can reach him. 0 turns it off.",
  },
};
