use alloc::{string::String, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    skill::{Skill, Skills},
    state::{
        player::Stats,
        questions::ApothecaryQuestion,
        words::{Half, Stat},
    },
    table::Table,
    wire::{record, tagged, wire_words},
    words::words,
};

words!(Inducement {
    TempAgencyCheerleader = "Temp Agency Cheerleader",
    PartTimeAssistantCoach = "Part-time Assistant Coach",
    WeatherMage = "Weather Mage",
    BlitzersBestKegs = "Blitzer's Best Kegs",
    SpecialPlay = "Special Play",
    ExtraTeamTraining = "Extra Team Training",
    Bribe = "Bribe",
    WanderingApothecary = "Wandering Apothecary",
    MortuaryAssistant = "Mortuary Assistant",
    PlagueDoctor = "Plague Doctor",
    RiotousRookies = "Riotous Rookies",
    HalflingMasterChef = "Halfling Master Chef",
    MercenaryPlayer = "Mercenary Player",
    JosefBugman = "Infamous Coaching Staff: Josef Bugman",
    KariColdsteel = "(In)Famous Coaching Staff: Kari Coldsteel",
    PapaSkullbones = "(In)Famous Coaching Staff: Papa Skullbones",
    GlandrilSilverwater = "(In)Famous Coaching Staff: Glandril Silverwater",
    KrotShockwhisker = "(In)Famous Coaching Staff: Krot Shockwhisker",
    AyleenAndar = "(In)Famous Coaching Staff: Ayleen Andar",
    ProfessorFronkelheim = "(In)Famous Coaching Staff: Professor Frönkelheim",
    MungoSpinecracker = "(In)Famous Coaching Staff: Mungo Spinecracker",
    FinkDaFixer = "(In)Famous Coaching Staff: Fink Da Fixer",
    SchielundScharlitan = "(In)Famous Coaching Staff: Schielund Scharlitan",
    WizardSportsWizard = "Wizard: Sports-Wizard",
    WizardChaosSorcerer = "Wizard: Chaos Sorcerer",
    WizardDruchiiSorceress = "Wizard: Druchii Sorceress",
    WizardAsurHighMage = "Wizard: Asur High Mage",
    WizardSlannMagePriest = "Wizard: Slann Mage Priest",
    WizardHorticulturalistOfNurgle = "Wizard: Horticulturalist of Nurgle",
    WizardSportsNecrotheurge = "Wizard: Sports Necrotheurge",
    WizardWickedWitch = "Wizard: Wicked Witch",
    WizardWarlockEngineer = "Wizard: Warlock Engineer",
    WizardOgreFirebelly = "Wizard: Ogre Firebelly",
    WizardNightGoblinShaman = "Wizard: Night Goblin Shaman",
    WizardHoratioXSchottenheim = "Named Wizard: Horatio X. Schottenheim",
    BiasedReferee = "Biased Referee",
    BiasedRefereeRanulfRedHokuli = "Biased Referee: Ranulf 'Red' Hokuli",
    BiasedRefereeThoronKorensson = "Biased Referee: Thoron Korensson",
    BiasedRefereeJormTheOgre = "Biased Referee: Jorm the Ogre",
    BiasedRefereeTrundlefootTriplets = "Biased Referee: The Trundlefoot Triplets",
    WaaaghDrummer = "WAAAGH! Drummer",
    CavortingNurgling = "Cavorting Nurgling",
    DwarfenRunesmith = "Dwarfen Runesmith",
    HalflingHotPot = "Halfling Hot Pot",
    MasterOfBallistics = "Master of Ballistics",
    BottlesOfHeadyBrew = "Bottles of Heady Brew",
    TeamMascot = "Team Mascot",
    MedicalUnguent = "Medical Unguent",
    DesperateMeasures = "Desperate Measures",
    CollegeWizard = "College Wizard",
    GiantMercenaryPlayer = "Giant Mercenary Player",
    LesserMagicPotion = "Lesser Magic Potion",
    SuperiorMagicPotion = "Superior Magic Potion",
    Sawbones = "Sawbones",
    SnackStand = "Snack Stand",
    NoviceWizard = "Novice Wizard",
    MagicPotion = "Magic Potion",
    Souvenir = "Souvenir",
    PrayersToNuffle = "Prayers to Nuffle",
    StarPlayer = "Star Player",
});

words!(Prayer {
    TreacherousTrapdoor = "Treacherous Trapdoor", Stiletto = "Stiletto", IronMan = "Iron Man",
    KnuckleDusters = "Knuckle Dusters", BlessingOfNuffle = "Blessing of Nuffle",
    MolesUnderThePitch = "Moles Under the Pitch", UnderScrutiny = "Under Scrutiny",
    IntensiveTraining = "Intensive Training",
});

words!(Measure {
    YouDope = "You Dope!", RazzleDazzle = "Razzle-Dazzle", Hangover = "Hangover", GrudgeMatch = "Grudge Match",
    SetPiece = "Set Piece", SportsEspionage = "Sports Espionage", DiscardedBananaSkin = "Discarded Banana Skin",
    MagicScroll = "Magic Scroll",
});

words!(Souvenir {
    SportsSandals = "Sports Sandals", SuntanLotion = "Suntan Lotion", Thong = "Thong", Sunglasses = "Sunglasses",
    Bottle = "Bottle", PukaShellNecklace = "Puka Shell Necklace", StickyBun = "Sticky Bun", Gatorcade = "Gatorcade",
});

words!(PotionEffect { ActFirst = "act-first", OrcaCola = "orca-cola", FungusBeer = "fungus-beer", Endurance = "endurance" });

words!(Provenance { Purchased = "purchased", Free = "free" });

wire_words!(
    Inducement,
    Prayer,
    Measure,
    Souvenir,
    PotionEffect,
    Provenance
);

record!(
    #[derive(Hash)]
    Profile {
        id: String = "id",
        advanced_league: bool = "advancedLeague",
        star_players_allowed: bool = "starPlayersAllowed"
    }
);

record!(#[derive(Hash)] Held {
    inducement: Inducement = "inducement", owner: TeamId = "ownerTeamId", quantity: i32 = "quantity",
    remaining: i32 = "remainingUses", price: i32 = "price", provenance: Provenance = "provenance",
    duration: Option<String> = "duration" as maybe,
});

record!(#[derive(Hash)] PrayerRoll { team: TeamId = "teamId", rejected: Vec<i32> = "rejectedRolls", result: i32 = "result", prayer: Prayer = "prayer" });

record!(#[derive(Hash)] MasterChef { half: Half = "half", rerolls: Table<TeamId, i32> = "rerolls" });

record!(#[derive(Default, Hash)] Inducements {
    profile: Option<Profile> = "profile" as maybe, budgets: Table<TeamId, i32> = "budgets",
    inventory: Vec<Held> = "inventory", confirmed: Table<TeamId, bool> = "confirmed",
    apothecary_used: Table<TeamId, bool> = "apothecaryUsed",
    pending_apothecary: Option<ApothecaryQuestion> = "pendingApothecaryDecision" as maybe,
    decision_seq: i32 = "decisionSeq", prayer_log: Vec<PrayerRoll> = "prayerLog",
    master_chef: Option<MasterChef> = "masterChef" as maybe,
});

record!(CatalogEntry {
    inducement: Inducement = "inducement",
    price: i32 = "price",
    max_count: i32 = "maxCount"
});

record!(SelectionLine {
    inducement: Inducement = "inducement",
    quantity: i32 = "quantity"
});

record!(Offer {
    profile: Profile = "profile", budgets: Table<TeamId, i32> = "budgets",
    catalogs: Table<TeamId, Vec<CatalogEntry>> = "catalogs", selections: Table<TeamId, Vec<SelectionLine>> = "selections",
    confirmed: Table<TeamId, bool> = "confirmed",
});

record!(Pregame {
    ready: Table<TeamId, bool> = "ready", offer: Option<Offer> = "offer" as maybe,
    buy_order: Option<Vec<TeamId>> = "buyOrder" as maybe, complete: Option<bool> = "complete" as maybe,
    resolving: Option<bool> = "resolving" as maybe,
});

record!(
    #[derive(Hash)]
    HeldMeasure {
        measure: Measure = "measure",
        used: bool = "used"
    }
);

record!(
    #[derive(Hash)]
    SkillGrant {
        player: PlayerId = "playerId",
        skill: Skill = "skill"
    }
);

record!(
    #[derive(Hash)]
    StatGrant {
        player: PlayerId = "playerId",
        stat: Stat = "stat",
        delta: i32 = "delta"
    }
);

tagged!(#[derive(Hash)] Grant by "kind" { Skill(SkillGrant) = "skill", Stat(StatGrant) = "stat" });

record!(#[derive(Hash)] Frog { player: PlayerId = "playerId", stats: Stats = "stats", skills: Skills = "skills", drives_left: Option<i32> = "drivesLeft" as maybe });

record!(
    #[derive(Hash)]
    PotionRecord {
        player: PlayerId = "playerId",
        effect: PotionEffect = "effect"
    }
);

record!(#[derive(Hash)] HeldSouvenir { team: TeamId = "teamId", souvenir: Souvenir = "souvenir", player: Option<PlayerId> = "playerId" as maybe });

record!(#[derive(Default, Hash)] VariantInducements {
    effects: Vec<PotionRecord> = "effects", dosed: Vec<PlayerId> = "dosedPlayerIds",
    souvenirs: Vec<HeldSouvenir> = "souvenirs", souvenirs_rolled: bool = "souvenirsRolled",
    half_grants: Vec<Grant> = "halfGrants",
});

record!(#[derive(Default, Hash)] MatchInducements {
    rolled: bool = "rolled", prayers: Table<TeamId, Vec<Prayer>> = "prayers",
    measures: Table<TeamId, Vec<HeldMeasure>> = "measures", grants: Vec<Grant> = "grants",
    doped: Vec<PlayerId> = "dopedPlayerIds", no_recovery: Vec<PlayerId> = "noRecoveryPlayerIds",
    sports_wizards: Option<Vec<TeamId>> = "sportsWizards" as maybe, frogs: Option<Vec<Frog>> = "frogs" as maybe,
    variant: Option<VariantInducements> = "variant" as maybe,
});
