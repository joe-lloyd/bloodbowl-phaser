use alloc::{string::String, sync::Arc, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    square::Square,
    state::words::{AfterPush, BlockFace},
    wire::{Names, Read, Wire, record, tagged, wire_words},
    words::words,
};

words!(RerollSource { Skill = "skill", Team = "team", Pro = "pro", Veteran = "veteran" });

words!(RollKind {
    Dodge = "dodge", Pickup = "pickup", Catch = "catch", Pass = "pass", Rush = "rush", Barricade = "barricade",
    Jump = "jump", Activation = "activation", Gaze = "gaze", SteadyFooting = "steady-footing",
});

words!(BitePurpose { SquigKnockDown = "squig-knock-down", SquigBlock = "squig-block" });

words!(Location { Pitch = "pitch", Crowd = "crowd" });

words!(CasualtyType { BadlyHurt = "badly-hurt", SeriouslyHurt = "seriously-hurt", Dead = "dead" });

words!(ResultKind { Ko = "ko", Casualty = "casualty" });

words!(CasualtyGrade {
    BadlyHurt = "Badly Hurt", SeriouslyHurt = "Seriously Hurt", SeriousInjury = "Serious Injury",
    LastingInjury = "Lasting Injury", Dead = "Dead",
});

words!(ChoiceKind {
    IronMan = "iron-man", KnuckleDusters = "knuckle-dusters", IntensiveTraining = "intensive-training",
    Hangover = "hangover", YouDope = "you-dope", TeamCaptain = "team-captain", SportsWizard = "sports-wizard",
    MagicPotion = "magic-potion", LesserMagicPotion = "lesser-magic-potion",
    SuperiorMagicPotion = "superior-magic-potion", Souvenir = "souvenir", NoviceWizard = "novice-wizard",
});

words!(Spell { Fireball = "fireball", Zap = "zap" });

words!(ApothecaryWord { Apothecary = "apothecary" });

words!(AssistSide { Attacker = "attacker", Defender = "defender" });

words!(AssistAction { Block = "block", Foul = "foul" });

words!(ChoiceStage { AttackerReroll = "attacker-reroll", Pick = "pick" });

wire_words!(
    RerollSource, RollKind, BitePurpose, Location, CasualtyType, ResultKind, CasualtyGrade, ChoiceKind, Spell,
    AssistSide, AssistAction, ChoiceStage, ApothecaryWord,
);

record!(RerollQuestion {
    player: PlayerId = "playerId", chooser: TeamId = "chooserTeamId", roll_kind: RollKind = "rollKind",
    roll_name: Option<String> = "rollName" as maybe, sources: Vec<RerollSource> = "sources",
    skill: Option<String> = "skill" as maybe, roll: i32 = "roll", needed: Option<i32> = "needed" as maybe,
});

record!(ScatterChoice { aim: Square = "aim", directions: Vec<i32> = "directions", step: i32 = "step" });

record!(ReactionQuestion {
    player: PlayerId = "playerId", chooser: TeamId = "chooserTeamId", skill: String = "skill", prompt: String = "prompt",
    opponent: Option<PlayerId> = "opponentId" as maybe, after_push: Option<AfterPush> = "afterPush" as maybe,
    square: Option<Square> = "square" as maybe, scatter: Option<ScatterChoice> = "scatter" as maybe,
});

record!(BiteQuestion {
    player: PlayerId = "playerId", chooser: TeamId = "chooserTeamId", targets: Vec<PlayerId> = "targetIds",
    purpose: Option<BitePurpose> = "purpose" as maybe,
});

record!(Interceptor { player: PlayerId = "playerId", name: Option<String> = "playerName" as maybe, modifier: i32 = "modifier" });

record!(InterceptionQuestion { chooser: TeamId = "chooserTeamId", passer: PlayerId = "passerId", candidates: Vec<Interceptor> = "candidates" });

record!(#[derive(Copy)] CasualtyRoll { grade: CasualtyGrade = "grade", lasting: Option<super::words::Stat> = "lasting" as maybe });

record!(ApothecaryQuestion {
    kind: ApothecaryWord = "type", id: String = "id", chooser: TeamId = "chooserTeamId", player: PlayerId = "playerId", result: ResultKind = "resultKind",
    location: Option<Location> = "location" as maybe, position: Option<Square> = "position" as maybe,
    casualty: Option<CasualtyType> = "casualtyType" as maybe, casualty_roll: Option<CasualtyRoll> = "casualtyRoll" as maybe,
    killer: Option<PlayerId> = "killerId" as maybe, arms_plague_ridden: Option<bool> = "armsPlagueRidden" as maybe,
});

record!(InducementQuestion {
    kind: ChoiceKind = "kind", chooser: TeamId = "chooserTeamId", players: Vec<PlayerId> = "playerIds",
    skills: Option<Vec<String>> = "skills" as maybe, stats: Option<Vec<super::words::Stat>> = "stats" as maybe,
    spells: Option<Vec<Spell>> = "spells" as maybe, item: Option<String> = "item" as maybe, optional: bool = "optional",
});

record!(FoulAssistsQuestion {
    player: PlayerId = "playerId", target: PlayerId = "targetId", chooser: TeamId = "chooserTeamId",
    available: i32 = "available", defensive: i32 = "defensive",
});

record!(ReserveMoveQuestion { chooser: TeamId = "chooserTeamId", players: Vec<PlayerId> = "playerIds", squares: Vec<Square> = "squares" });

record!(AssistOffer { player: PlayerId = "playerId", sides: Vec<AssistSide> = "sides" });

record!(CrossAssistQuestion {
    chooser: TeamId = "chooserTeamId", attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId",
    action: AssistAction = "action", offers: Vec<AssistOffer> = "offers",
});

tagged!(Question by "type" {
    Reroll(RerollQuestion) = "reroll",
    Reaction(ReactionQuestion) = "reaction",
    Bite(BiteQuestion) = "bite-target",
    Interception(InterceptionQuestion) = "interception",
    Apothecary(ApothecaryQuestion) = "apothecary",
    Inducement(InducementQuestion) = "inducement-choice",
    FoulAssists(FoulAssistsQuestion) = "foul-assists",
    ReserveMove(ReserveMoveQuestion) = "reserve-move",
    CrossAssist(CrossAssistQuestion) = "cross-assist",
});

#[derive(Clone, Debug, Default, PartialEq)]
pub struct InducementAnswer {
    pub player: Option<PlayerId>,
    pub skill: Option<Arc<str>>,
    pub stat: Option<super::words::Stat>,
    pub spell: Option<Spell>,
    pub square: Option<Square>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Answer {
    Reroll { accept: bool, source: Option<RerollSource> },
    Accept(bool),
    Bite(Option<PlayerId>),
    Interceptor(Option<PlayerId>),
    Inducement(InducementAnswer),
    FoulAssists(i32),
    ReserveMove(Option<(PlayerId, Square)>),
    CrossAssist(Vec<(PlayerId, AssistSide)>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BlockDie(pub BlockFace);

const fn icon(face: BlockFace) -> (&'static str, &'static str) {
    match face {
        BlockFace::BothDown => ("/assets/dice/block_dice_both_down_1765911752228.png", "Both Down"),
        BlockFace::Skull => ("/assets/dice/block_dice_skull_1765911765691.png", "Attacker Down"),
        BlockFace::Push => ("/assets/dice/block_dice_push_1765911780125.png", "Push"),
        BlockFace::Pow => ("/assets/dice/block_dice_pow_1765911794882.png", "POW!"),
        BlockFace::PowDodge => ("/assets/dice/block_dice_pow_dodge_1765911812595.png", "POW!/Dodge"),
    }
}

impl BlockDie {
    #[must_use]
    pub const fn label(self) -> &'static str {
        icon(self.0).1
    }
}

record!(BlockDieRecord { face: BlockFace = "type", icon: String = "icon", label: String = "label" });

impl Wire for BlockDie {
    fn to_json(&self, names: &Names) -> crate::json::Json {
        let (icon, label) = icon(self.0);
        BlockDieRecord { face: self.0, icon: icon.into(), label: label.into() }.to_json(names)
    }

    fn from_json(json: &crate::json::Json, names: &Names) -> Read<Self> {
        BlockDieRecord::from_json(json, names).map(|record| Self(record.face))
    }
}

record!(KickoffEventPending {
    chooser: TeamId = "chooserTeamId", event: super::kick::KickoffEvent = "event", selection_limit: i32 = "selectionLimit",
    selected: Vec<PlayerId> = "selectedPlayerIds", moved: Vec<PlayerId> = "movedPlayerIds",
    awaiting_placement: Vec<PlayerId> = "awaitingPlacement", landing: Option<Square> = "landingSquare" as maybe,
});

record!(BlockDicePending {
    attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId", chooser: TeamId = "chooserTeamId",
    options: Vec<BlockDie> = "options", stage: Option<ChoiceStage> = "choiceStage" as maybe,
    team_reroll: Option<bool> = "teamRerollAvailable" as maybe, pro: Option<bool> = "proAvailable" as maybe,
    brawler: Option<bool> = "brawlerAvailable" as maybe, veteran: Option<bool> = "veteranRerollAvailable" as maybe,
});

record!(PushPending {
    attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId", result: String = "resultType",
    after_push: Option<AfterPush> = "afterPush" as maybe, chooser: Option<TeamId> = "chooserTeamId" as maybe,
    options: Vec<Square> = "options",
});

record!(FollowUpPending { attacker: PlayerId = "attackerId", target: Square = "targetSquare" });

record!(TouchbackPending { team: TeamId = "teamId" });

record!(SeenApothecary {
    id: String = "id", chooser: TeamId = "chooserTeamId", player: PlayerId = "playerId", result: ResultKind = "resultKind",
    location: Option<Location> = "location" as maybe, position: Option<Square> = "position" as maybe,
    casualty: Option<CasualtyType> = "casualtyType" as maybe, casualty_roll: Option<CasualtyRoll> = "casualtyRoll" as maybe,
    killer: Option<PlayerId> = "killerId" as maybe, arms_plague_ridden: Option<bool> = "armsPlagueRidden" as maybe,
});

tagged!(Pending by "type" {
    Reroll(RerollQuestion) = "reroll",
    Reaction(ReactionQuestion) = "reaction",
    Bite(BiteQuestion) = "bite-target",
    Interception(InterceptionQuestion) = "interception",
    Apothecary(SeenApothecary) = "apothecary",
    Inducement(InducementQuestion) = "inducement-choice",
    FoulAssists(FoulAssistsQuestion) = "foul-assists",
    ReserveMove(ReserveMoveQuestion) = "reserve-move",
    CrossAssist(CrossAssistQuestion) = "cross-assist",
    KickoffEvent(KickoffEventPending) = "kickoff-event",
    BlockDice(BlockDicePending) = "block-dice",
    PushDirection(PushPending) = "push-direction",
    FollowUp(FollowUpPending) = "follow-up",
    Touchback(TouchbackPending) = "touchback",
});

impl From<Question> for Pending {
    fn from(question: Question) -> Self {
        match question {
            Question::Reroll(asked) => Self::Reroll(asked),
            Question::Reaction(asked) => Self::Reaction(asked),
            Question::Bite(asked) => Self::Bite(asked),
            Question::Interception(asked) => Self::Interception(asked),
            Question::Apothecary(asked) => Self::Apothecary(SeenApothecary {
                id: asked.id,
                chooser: asked.chooser,
                player: asked.player,
                result: asked.result,
                location: asked.location,
                position: asked.position,
                casualty: asked.casualty,
                casualty_roll: None,
                killer: None,
                arms_plague_ridden: None,
            }),
            Question::Inducement(asked) => Self::Inducement(asked),
            Question::FoulAssists(asked) => Self::FoulAssists(asked),
            Question::ReserveMove(asked) => Self::ReserveMove(asked),
            Question::CrossAssist(asked) => Self::CrossAssist(asked),
        }
    }
}
