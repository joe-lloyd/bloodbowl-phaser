use alloc::{string::String, sync::Arc, vec::Vec};

use crate::{
    json::{Json, Record},
    wire::{Names, Read, Wire, wire_words},
};

macro_rules! placed_words {
    ($name:ident { $($variant:ident = $place:literal $word:literal),+ $(,)? }) => {
        crate::words::words!($name { $($variant = $word),+ });

        impl $name {
            #[must_use]
            pub const fn place(self) -> u8 {
                match self { $(Self::$variant => $place),+ }
            }
        }
    };
}

placed_words!(Skill {
    Catch = 0 "Catch",
    Defensive = 1 "Defensive",
    DivingCatch = 2 "Diving Catch",
    DivingTackle = 3 "Diving Tackle",
    Dodge = 4 "Dodge",
    HitAndRun = 5 "Hit and Run",
    JumpUp = 6 "Jump Up",
    Leap = 7 "Leap",
    SafePairOfHands = 8 "Safe Pair of Hands",
    Sidestep = 9 "Sidestep",
    Sprint = 10 "Sprint",
    SureFeet = 11 "Sure Feet",
    DirtyPlayer = 12 "Dirty Player",
    EyeGouge = 13 "Eye Gouge",
    Fumblerooski = 14 "Fumblerooski",
    LethalFlight = 15 "Lethal Flight",
    LoneFouler = 16 "Lone Fouler",
    PileDriver = 17 "Pile Driver",
    PutTheBootIn = 18 "Put the Boot In",
    QuickFoul = 19 "Quick Foul",
    Saboteur = 20 "Saboteur",
    Shadowing = 21 "Shadowing",
    SneakyGit = 22 "Sneaky Git",
    ViolentInnovator = 23 "Violent Innovator",
    Block = 24 "Block",
    Dauntless = 25 "Dauntless",
    Fend = 26 "Fend",
    Frenzy = 27 "Frenzy",
    Kick = 28 "Kick",
    Pro = 29 "Pro",
    SteadyFooting = 30 "Steady Footing",
    StripBall = 31 "Strip Ball",
    SureHands = 32 "Sure Hands",
    Tackle = 33 "Tackle",
    Taunt = 34 "Taunt",
    Wrestle = 35 "Wrestle",
    BigHand = 36 "Big Hand",
    Claws = 37 "Claws",
    DisturbingPresence = 38 "Disturbing Presence",
    ExtraArms = 39 "Extra Arms",
    FoulAppearance = 40 "Foul Appearance",
    Horns = 41 "Horns",
    IronHardSkin = 42 "Iron Hard Skin",
    MonstrousMouth = 43 "Monstrous Mouth",
    PrehensileTail = 44 "Prehensile Tail",
    Tentacles = 45 "Tentacles",
    TwoHeads = 46 "Two Heads",
    VeryLongLegs = 47 "Very Long Legs",
    Accurate = 48 "Accurate",
    Cannoneer = 49 "Cannoneer",
    CloudBurster = 50 "Cloud Burster",
    DumpOff = 51 "Dump-Off",
    GiveAndGo = 52 "Give and Go",
    HailMaryPass = 53 "Hail Mary Pass",
    Leader = 54 "Leader",
    NervesOfSteel = 55 "Nerves of Steel",
    OnTheBall = 56 "On the Ball",
    Pass = 57 "Pass",
    Punt = 58 "Punt",
    SafePass = 59 "Safe Pass",
    ArmBar = 60 "Arm Bar",
    Brawler = 61 "Brawler",
    BreakTackle = 62 "Break Tackle",
    Bullseye = 63 "Bullseye",
    Grab = 64 "Grab",
    Guard = 65 "Guard",
    Juggernaut = 66 "Juggernaut",
    MightyBlow = 67 "Mighty Blow",
    MultipleBlock = 68 "Multiple Block",
    StandFirm = 69 "Stand Firm",
    StrongArm = 70 "Strong Arm",
    ThickSkull = 71 "Thick Skull",
    AlwaysHungry = 72 "Always Hungry",
    AnimalSavagery = 73 "Animal Savagery",
    Animosity = 74 "Animosity",
    BallAndChain = 75 "Ball & Chain",
    Bloodlust = 76 "Bloodlust",
    Bombardier = 77 "Bombardier",
    BoneHead = 78 "Bone Head",
    BreatheFire = 79 "Breathe Fire",
    BreatheFireIce = 80 "Breathe Fire (Ice)",
    Chainsaw = 81 "Chainsaw",
    Decay = 82 "Decay",
    Drunkard = 83 "Drunkard",
    Hatred = 84 "Hatred",
    HypnoticGaze = 85 "Hypnotic Gaze",
    Insignificant = 86 "Insignificant",
    KickTeamMate = 87 "Kick Team-Mate",
    Loner = 88 "Loner",
    MyBall = 89 "My Ball",
    NoBall = 90 "No Ball",
    PickMeUp = 91 "Pick-Me-Up",
    PlagueRidden = 92 "Plague Ridden",
    Pogo = 93 "Pogo",
    ProjectileVomit = 94 "Projectile Vomit",
    ReallyStupid = 95 "Really Stupid",
    Regeneration = 96 "Regeneration",
    RightStuff = 97 "Right Stuff",
    SecretWeapon = 98 "Secret Weapon",
    Stab = 99 "Stab",
    SquigRage = 100 "Squig Rage",
    SquigRestraint = 101 "Squig Restraint",
    Stunty = 102 "Stunty",
    Swoop = 103 "Swoop",
    TakeRoot = 104 "Take Root",
    ThrowTeamMate = 105 "Throw Team-mate",
    TimmmBer = 106 "Timmm-ber!",
    Titchy = 107 "Titchy",
    Trickster = 108 "Trickster",
    UnchannelledFury = 109 "Unchannelled Fury",
    Unsteady = 110 "Unsteady",
});

wire_words!(Skill);

const fn bit(skill: Skill) -> u128 {
    1_u128.wrapping_shl(u32::from_be_bytes([0, 0, 0, skill.place()]))
}

#[derive(Clone, Debug, PartialEq)]
pub struct Known {
    pub skill: Skill,
    pub parameter: Option<Json>,
    pub granted: bool,
}

impl Known {
    #[must_use]
    pub const fn plain(skill: Skill) -> Self {
        Self {
            skill,
            parameter: None,
            granted: false,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Skills {
    held: u128,
    list: Arc<Vec<Known>>,
}

impl Skills {
    #[must_use]
    pub const fn has(&self, skill: Skill) -> bool {
        self.held & bit(skill) != 0
    }

    #[must_use]
    pub fn find(&self, skill: Skill) -> Option<&Known> {
        self.list.iter().find(|known| known.skill == skill)
    }

    pub fn iter(&self) -> impl Iterator<Item = &Known> {
        self.list.iter()
    }

    pub fn learn(&mut self, known: Known) {
        self.held |= bit(known.skill);
        Arc::make_mut(&mut self.list).push(known);
    }

    pub fn forget(&mut self, skill: Skill) {
        let list = Arc::make_mut(&mut self.list);
        if let Some(place) = list.iter().position(|known| known.skill == skill) {
            list.remove(place);
        }
        if self.find(skill).is_none() {
            self.held &= !bit(skill);
        }
    }

    #[must_use]
    pub fn parameter(&self, skill: Skill) -> Option<&Json> {
        self.find(skill).and_then(|known| known.parameter.as_ref())
    }
}

impl FromIterator<Known> for Skills {
    fn from_iter<I: IntoIterator<Item = Known>>(list: I) -> Self {
        let list: Vec<Known> = list.into_iter().collect();
        Self {
            held: list.iter().fold(0, |held, known| held | bit(known.skill)),
            list: Arc::new(list),
        }
    }
}

impl Wire for Known {
    fn to_json(&self, names: &Names) -> Json {
        let mut record = names.book.entry(self.skill).cloned().unwrap_or_else(Record::new);
        record.insert("type".into(), self.skill.to_json(names));
        if let Some(parameter) = &self.parameter {
            record.insert("parameter".into(), parameter.clone());
        }
        if self.granted {
            record.insert("scenarioGranted".into(), Json::Flag(true));
        }
        Json::Record(record)
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        let word = json.get("type").unwrap_or(json);
        Ok(Self {
            skill: Skill::from_json(word, names)?,
            parameter: json.get("parameter").cloned(),
            granted: json.get("scenarioGranted") == Some(&Json::Flag(true)),
        })
    }
}

impl Wire for Skills {
    fn to_json(&self, names: &Names) -> Json {
        Json::List(self.iter().map(|known| known.to_json(names)).collect())
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        Vec::<Known>::from_json(json, names).map(|list| list.into_iter().collect())
    }
}

#[derive(Clone, Debug, Default)]
pub struct SkillBook(Vec<(Skill, Record)>);

impl SkillBook {
    #[must_use]
    pub const fn new(entries: Vec<(Skill, Record)>) -> Self {
        Self(entries)
    }

    #[must_use]
    pub fn entry(&self, skill: Skill) -> Option<&Record> {
        self.0.iter().find(|(known, _)| *known == skill).map(|(_, record)| record)
    }

    #[must_use]
    pub fn category(&self, skill: Skill) -> Option<&str> {
        self.entry(skill)?.get("category")?.text()
    }

    #[must_use]
    pub fn description(&self, skill: Skill) -> Option<String> {
        self.entry(skill)?.get("description")?.text().map(Into::into)
    }
}
