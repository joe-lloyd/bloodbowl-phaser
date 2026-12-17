export const profiles = [
  ["The triallist", "Six years on the bench taught you to spot an empty wing. You still count everyone back in after a hit.", "Alf kept your first shirt. Ask what he stitched inside."],
  ["Bookmaker · Goblin", "Pip lays odds on every drive except the ones he plays in. He says it’s ethics. Nell says it’s nerves.", "He’s given both teams the same lucky coin."],
  ["Crown head coach", "Venn promised a fair trial after he signed his son. He keeps a second team sheet for the press.", "Ask him to read yesterday’s date aloud."],
  ["Publican · Ogre", "Nell can stop a carriage with one hand. She keeps the other free for a pint. Every broken glass goes on the team tab.", "The landlord wants a goal before the last bell."],
  ["Courier · Skaven", "Wick delivers anything that fits through a drain grate. His sister Minn handles the things that bite.", "Something in his bag is calling fouls."],
  ["Crown winger · Human", "Kit wants one clean touchdown without his father calling the play. He knows exactly who earned his shirt.", "Give him the ball and let him choose the route."],
  ["Hired star · Ogre", "Walter charges by the drive and sends a handwritten apology for every fracture. His carriage is waiting.", "The fishmongers can’t afford overtime."],
  ["League official", "He called a fair game once. They put him in a sack. He now carries a spare whistle inside his boot.", "Someone else is blowing the first one."],
  ["Kit keeper", "Alf measures a season in loose buttons and names unpicked. He’s been saving a coat in your size.", "He knows which Crown players are wearing borrowed boots."],
  ["Outside runner · Skaven", "Minn delivers messages faster than Wick can seal them. She wants her own number, not her brother’s spare.", "She’s found a dry lane behind the fish stalls."],
  ["Rookie · Orc", "Ash draws each play on the back of her hand. When the ink washes off, she has to make the call herself.", "She’s added an arrow that isn’t in your playbook."],
] as const;

export const places = [
  ["Crown training ground", "A rain-soaked trial. The scouts have already shut their notebooks."],
  ["The Bent Penny", "Last orders. Four shirts hang behind the bar, still warm from the last team."],
  ["Sluice gates", "Five turns before the locks open. The sludge sticks to everything, especially the ball."],
  ["Crown Stadium", "The league seats are empty. Every window across the street is packed."],
  ["Fish market", "A hired star, a slippery flank and a prize purse in the ice box."],
  ["Changing room", "An empty hook between two lockers. Someone’s taken the eighth shirt."],
  ["Low Ward", "The whole neighbourhood knows the score before the whistle goes."],
  ["The docks", "Three boats leave at dawn. The result decides which one will take you."],
  ["Frostgate", "The winter road ends at a frozen pitch. The home team rents out studs by the turn."],
  ["The Cup grounds", "Three bells and a silver cup. The cheap seats know every word of the Low Ward song."],
] as const;

export const hooks = [
  ["The second team sheet", 5, 12, "Funny thing about that list, kid. Ink’s dry. Your trial hasn’t started.", "Show me.", "There. Venn signed it yesterday. His boy’s in blue ink.", "Put it away.", "Right. Give the crowd a name to chant instead.", 1, 1, 2],
  ["Two heads", 1, 5, "You won the toss. So did they. Small problem with the coin.", "Let me see.", "Lovely, isn’t it? My portrait on both sides.", "Call it tails.", "That’s the spirit. We’ll take the ball off them ourselves.", 3, 1, 2],
  ["Handle with care", 2, 8, "Says here I owe a refund if the parcel gets bruised.", "Wrap it up.", "Tried that. It ate the string.", "Give it to me.", "It asked for me by name. That’s the bit I don’t like.", 1, 5, 4],
  ["Meter running", 4, 10, "I did book the carriage for half past. Is there a clock here?", "It’s nearly time.", "Then I’ll have to flatten you all at once.", "We broke it.", "A pity. I was planning to use it as a shield.", 2, 1, 3],
  ["Through the ice", 4, 13, "One stall’s got a clean run to the line. I need you to make noise.", "Start a fight?", "I said noise. Try cheering for me.", "What’s the catch?", "You’re buying twelve stone of haddock.", 1, 6, 3],
  ["Boot money", 6, 7, "I’ve bet the rent Crown won’t score. You’ll get a room if I’m right.", "Which room?", "Upstairs. Mind the hole in the floor.", "What if we lose?", "Same room. Bring a ladder.", 2, 1, 4],
  ["The last arrow", 3, 14, "There’s one arrow left on my hand, Coach. It points at me.", "Trust it.", "Then tell the big ones to duck.", "I drew that?", "No. I did. You keep forgetting I can run.", 1, 1, 4],
] as const;
