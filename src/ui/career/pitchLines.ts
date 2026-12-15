export const pitchLines = {
  marked: [9, "Number two! Get this lump off me!"],
  open: [9, "I’m open! Over here!"],
  caught: [9, "Got it! Dad, did you see?"],
  incoming: [6, "Both hands, Kit! Both hands!"],
  pip: [5, "You get the ball. I’ll look busy."],
  nell: [7, "Right. Which one spilled my pint?"],
  possession: [5, "It’s ours! Nobody do anything clever."],
  pubLoss: [7, "Oi! Those are our shirts!"],
  parcel: [8, "It’s kicking again. Let’s move!"],
  parcelHit: [11, "That’s a foul! I think."],
  star: [10, "Would you mind standing a little closer?"],
  starDown: [11, "Someone get a bigger stretcher!"],
  minn: [13, "I’ve got it! Give me room down the side!"],
  reply: [11, "One drive. And mind the fish!"],
  turnover: [12, "That’s all right. Win it back."],
  mirror: [6, "Same as the trial, Kit. Down the wing!"],
  rival: [9, "You remember this bit, don’t you?"],
  ash: [14, "I remember the arrows, Coach. Go!"],
  coach: [12, "Go on, Coach. Give ’em something new."],
  last: [12, "Last turn, Coach. Make it count."],
} as const;

export type PitchLine = typeof pitchLines[keyof typeof pitchLines];
