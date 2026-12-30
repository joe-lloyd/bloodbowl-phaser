use crate::{wire::wire_words, words::words};

words!(Phase { SandboxIdle = "SANDBOX_IDLE", Setup = "SETUP", Kickoff = "KICKOFF", Play = "PLAY", Touchdown = "TOUCHDOWN", Halftime = "HALFTIME", GameOver = "GAME_OVER" });

words!(SubPhase {
    Intro = "INTRO", Weather = "WEATHER", CoinFlip = "COIN_FLIP", SetupKicking = "SETUP_KICKING",
    SetupReceiving = "SETUP_RECEIVING", SetupKickoff = "SETUP_KICKOFF", RollKickoff = "ROLL_KICKOFF",
    ResolveKickoff = "RESOLVE_KICKOFF", PlaceBall = "PLACE_BALL", TurnReceiving = "TURN_RECEIVING",
    TurnKicking = "TURN_KICKING", Scoring = "SCORING", RecoverKo = "RECOVER_KO", SecretWeapons = "SECRET_WEAPONS",
});

words!(Status { Active = "Active", Prone = "Prone", Stunned = "Stunned", Ko = "KO", Injured = "Injured", Dead = "Dead", Reserve = "Reserve", Removed = "Removed" });

words!(ConditionKind { Distracted = "Distracted", Rooted = "Rooted", Chomped = "Chomped", EyeGouged = "Eye Gouged", Frog = "Frog" });

words!(Injury {
    None = "None", BadlyHurt = "Badly Hurt", MissNextGame = "Miss Next Game", NigglingInjury = "Niggling Injury",
    StatDecreaseMa = "-1 MA", StatDecreaseSt = "-1 ST", StatDecreaseAg = "-1 AG", StatDecreasePa = "-1 PA",
    StatDecreaseAv = "-1 AV", Dead = "Dead",
});

words!(PlayerKind { Roster = "roster", Journeyman = "journeyman", Star = "star" });

words!(Stat { Ma = "MA", St = "ST", Ag = "AG", Pa = "PA", Av = "AV" });

words!(KeyWord {
    Animal = "Animal", Beastman = "Beastman", Construct = "Construct", Dwarf = "Dwarf", Elf = "Elf", Ghoul = "Ghoul",
    Gnoblar = "Gnoblar", Gnome = "Gnome", Goblin = "Goblin", Halfling = "Halfling", Human = "Human",
    Lizardman = "Lizardman", Minotaur = "Minotaur", Ogre = "Ogre", Orc = "Orc", Skaven = "Skaven",
    Skeleton = "Skeleton", Snotling = "Snotling", Spawn = "Spawn", Squig = "Squig", Treeman = "Treeman",
    Troll = "Troll", Undead = "Undead", Vampire = "Vampire", Werewolf = "Werewolf", Wraith = "Wraith",
    Yhetee = "Yhetee", Zombie = "Zombie", Lineman = "Lineman", Blitzer = "Blitzer", Catcher = "Catcher",
    Thrower = "Thrower", Blocker = "Blocker", Runner = "Runner", Special = "Special", BigGuy = "Big Guy",
    Thrall = "Thrall",
});

words!(Action {
    Move = "move", Block = "block", MultipleBlock = "multipleBlock", Blitz = "blitz", Pass = "pass", Punt = "punt",
    Handoff = "handoff", Foul = "foul", ThrowTeamMate = "throwTeamMate", SecureBall = "secureBall",
    Special = "special", Stab = "stab", BreatheFire = "breatheFire", Vomit = "vomit", Gaze = "gaze", Chomp = "chomp",
    Chainsaw = "chainsaw", ThrowBomb = "throwBomb", BallAndChain = "ballAndChain", Forgoe = "forgoe",
});

words!(BlockReplacement { Stab = "stab", Chainsaw = "chainsaw", BreatheFire = "breatheFire", Chomp = "chomp", Vomit = "vomit" });

words!(TeamMateMode { Throw = "throw", Kick = "kick" });

words!(Venue { Stadium = "stadium", Street = "street", Beach = "beach", GutterStreet = "gutter-street", GutterSewer = "gutter-sewer", Deathbowl = "deathbowl" });

words!(MatchType { Sevens = "sevens", StreetBowl = "street-bowl", BeachBowl = "beach-bowl", GutterBowl = "gutter-bowl", Deathbowl = "deathbowl" });

words!(LostBall { Conch = "conch", BeachBall = "beach-ball" });

words!(KickStage { Reaction = "reaction", Event = "event", Coach = "coach", HighKick = "high-kick", Scatter = "scatter", Landing = "landing", Placing = "placing", Landed = "landed" });

words!(DriveCondition { Seagulls = "seagulls", LooseDogs = "loose-dogs", StickySludge = "sticky-sludge", SwarmOfRats = "swarm-of-rats", RoundOnUs = "round-on-us" });

words!(WideZone { Top = "top", Bottom = "bottom" });

words!(Concession { NotOffered = "not-offered", Pending = "pending", Continue = "continue", Conceded = "conceded" });

words!(RestrictionId {
    SetupArea = "setup-area", NeutralZone = "neutral-zone", DuplicateSquare = "duplicate-square",
    WideZoneLimit = "wide-zone-limit", LineOfScrimmage = "line-of-scrimmage", ShortHandedLine = "short-handed-line",
    MaxSeven = "max-seven", RequiredPlayerCount = "required-player-count", ConcessionDecision = "concession-decision",
    TeamCaptain = "team-captain",
});

words!(Half { First = "h1", Second = "h2" });

words!(Ending { Completed = "completed", Concession = "concession", Forfeit = "forfeit" });

words!(BlockFace { BothDown = "both-down", Skull = "skull", Push = "push", Pow = "pow", PowDodge = "pow-dodge" });

words!(AfterPush { Down = "down", Standing = "standing", Frenzy = "frenzy" });

words!(Weather {
    SwelteringHeat = "Sweltering Heat", VerySunny = "Very Sunny", Nice = "Nice", PouringRain = "Pouring Rain",
    Blizzard = "Blizzard", Smog = "Smog", Wind = "Wind", Normal = "Normal", Rain = "Rain", Snow = "Snow",
    TropicalStorm = "Tropical Storm", CloudsOfSmog = "Clouds of Smog", HowlingWinds = "Howling Winds",
    ANormalDay = "A Normal Day", SuddenDownpour = "Sudden Downpour", AStormyNight = "A Stormy Night",
    UnbearableStench = "Unbearable Stench", SpiltSewage = "Spilt Sewage",
    NoMoreDisgustingThanUsual = "No More Disgusting Than Usual", ItsGettingWarm = "It's Getting Warm",
    UndergroundHeatwave = "Underground Heatwave",
});

wire_words!(
    Weather,
    Phase,
    SubPhase,
    Status,
    ConditionKind,
    Injury,
    PlayerKind,
    Stat,
    KeyWord,
    Action,
    BlockReplacement,
    TeamMateMode,
    Venue,
    MatchType,
    LostBall,
    KickStage,
    DriveCondition,
    WideZone,
    Concession,
    RestrictionId,
    Half,
    Ending,
    BlockFace,
    AfterPush,
);
