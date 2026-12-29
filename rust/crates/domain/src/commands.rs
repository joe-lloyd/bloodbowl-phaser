use alloc::{string::String, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    state::{
        questions::{RerollSource, Spell},
        words::{Action, BlockReplacement, Stat, TeamMateMode},
    },
    wire::{record, tagged, wire_words},
    words::words,
};

words!(SpecialAction { Chainsaw = "chainsaw", BreatheFire = "breatheFire", Chomp = "chomp", Vomit = "vomit", Gaze = "gaze" });

words!(DeploymentRole { Line = "line", Support = "support", Flank = "flank", Deep = "deep" });

words!(SwoopFacing { North = "north", East = "east", South = "south", West = "west" });

wire_words!(SpecialAction, DeploymentRole, SwoopFacing);

record!(Nothing {});

record!(MoveStep { x: i32 = "x", y: i32 = "y", reckless: Option<bool> = "reckless" as maybe });

record!(FormationPosition {
    player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y", role: Option<DeploymentRole> = "role" as maybe,
});

record!(ReadyWeather { team: TeamId = "teamId" });

record!(StartSetup { kicking_team: TeamId = "kickingTeamId" });

record!(PlacePlayer { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(RemovePlayer { player: PlayerId = "playerId" });

record!(SwapPlayers { player1: PlayerId = "player1Id", player2: PlayerId = "player2Id" });

record!(ApplyFormation { team: TeamId = "teamId", formation: Vec<FormationPosition> = "formation" });

record!(SetupConcession { team: TeamId = "teamId", concede: bool = "concede" });

record!(ConfirmSetup { team: TeamId = "teamId" });

record!(SelectKicker { player: PlayerId = "playerId" });

record!(KickBall { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(KickoffSelectPlayer { player: PlayerId = "playerId" });

record!(KickoffMovePlayer { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(KickoffPlacePlayer { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(DeclareAction {
    player: PlayerId = "playerId", action: Action = "action",
    block_replacement: Option<BlockReplacement> = "blockReplacement" as maybe,
    razzle_dazzle: Option<bool> = "razzleDazzle" as maybe, against: Option<TeamId> = "against" as maybe,
    team_mate_mode: Option<TeamMateMode> = "teamMateMode" as maybe,
});

record!(CancelAction { player: PlayerId = "playerId" });

record!(Move { player: PlayerId = "playerId", path: Vec<MoveStep> = "path" });

record!(Fumblerooski { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(Jump { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(StandUp { player: PlayerId = "playerId" });

record!(Block { attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId" });

record!(MultipleBlock {
    attacker: PlayerId = "attackerId", defender1: PlayerId = "defender1Id", defender2: PlayerId = "defender2Id",
});

record!(Pass { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y", hail_mary: Option<bool> = "hailMary" as maybe });

record!(Punt { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(Handoff { player: PlayerId = "playerId", target: PlayerId = "targetId" });

record!(Foul { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(Stab { attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId" });

record!(ThrowTeammate {
    thrower: PlayerId = "throwerId", teammate: PlayerId = "teammateId", x: i32 = "x", y: i32 = "y",
    mode: Option<TeamMateMode> = "mode" as maybe, swoop_facing: Option<SwoopFacing> = "swoopFacing" as maybe,
});

record!(ThrowBomb { thrower: PlayerId = "throwerId", x: i32 = "x", y: i32 = "y" });

record!(BallAndChain { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(KeepBlockDice { attacker: PlayerId = "attackerId" });

record!(TeamRerollBlock { attacker: PlayerId = "attackerId" });

record!(ProRerollBlock { attacker: PlayerId = "attackerId", die_index: i32 = "dieIndex" });

record!(BrawlerRerollBlock { attacker: PlayerId = "attackerId" });

record!(VeteranRerollBlock { attacker: PlayerId = "attackerId" });

record!(SpecialActionUse {
    action: SpecialAction = "action", attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId",
});

record!(EndActivation { player: PlayerId = "playerId" });

record!(AwardMvp { team: TeamId = "teamId", nominated_players: Vec<PlayerId> = "nominatedPlayerIds" });

record!(AssignAwardedTouchdown { player: PlayerId = "playerId" });

record!(ChooseBlockResult { index: i32 = "index" });

record!(ChoosePushDirection { x: i32 = "x", y: i32 = "y" });

record!(ChooseFollowUp { follow_up: bool = "followUp" });

record!(UseReroll { accept: bool = "accept", source: Option<RerollSource> = "source" as maybe });

record!(UseReaction { accept: bool = "accept" });

record!(ChooseBiteTarget { player: Option<PlayerId> = "playerId" as maybe });

record!(ChooseInterception { player: Option<PlayerId> = "playerId" as maybe });

record!(Touchback { player: PlayerId = "playerId" });

record!(UseApothecary { accept: bool = "accept" });

record!(ChooseInducement {
    player: Option<PlayerId> = "playerId" as maybe, skill: Option<String> = "skill" as maybe,
    stat: Option<Stat> = "stat" as maybe, spell: Option<Spell> = "spell" as maybe,
    x: Option<i32> = "x" as maybe, y: Option<i32> = "y" as maybe,
});

record!(ChooseFoulAssists { count: i32 = "count" });

record!(MoveReserve { player: PlayerId = "playerId", x: i32 = "x", y: i32 = "y" });

record!(LendAssists { to_attacker: Vec<PlayerId> = "toAttacker", to_defender: Vec<PlayerId> = "toDefender" });

record!(SelectInducement { team: TeamId = "teamId", inducement: String = "inducement", quantity: i32 = "quantity" });

record!(RemoveInducement { team: TeamId = "teamId", inducement: String = "inducement" });

record!(ConfirmInducements { team: TeamId = "teamId" });

record!(LegalActions { player: Option<PlayerId> = "playerId" as maybe });

tagged!(Command by "type" {
    CoinFlip(Nothing) = "coin-flip",
    ReadyWeather(ReadyWeather) = "ready-weather",
    StartSetup(StartSetup) = "start-setup",
    PlacePlayer(PlacePlayer) = "place-player",
    RemovePlayer(RemovePlayer) = "remove-player",
    SwapPlayers(SwapPlayers) = "swap-players",
    ApplyFormation(ApplyFormation) = "apply-formation",
    SetupConcession(SetupConcession) = "setup-concession",
    ConfirmSetup(ConfirmSetup) = "confirm-setup",
    SelectKicker(SelectKicker) = "select-kicker",
    KickBall(KickBall) = "kick-ball",
    KickoffSelectPlayer(KickoffSelectPlayer) = "kickoff-select-player",
    KickoffMovePlayer(KickoffMovePlayer) = "kickoff-move-player",
    KickoffPlacePlayer(KickoffPlacePlayer) = "kickoff-place-player",
    KickoffConfirm(Nothing) = "kickoff-confirm",
    KickoffSkip(Nothing) = "kickoff-skip",
    KickoffReselect(Nothing) = "kickoff-reselect",
    DeclareAction(DeclareAction) = "declare-action",
    CancelAction(CancelAction) = "cancel-action",
    Move(Move) = "move",
    Fumblerooski(Fumblerooski) = "fumblerooski",
    Jump(Jump) = "jump",
    StandUp(StandUp) = "stand-up",
    Block(Block) = "block",
    MultipleBlock(MultipleBlock) = "multiple-block",
    Pass(Pass) = "pass",
    Punt(Punt) = "punt",
    Handoff(Handoff) = "handoff",
    Foul(Foul) = "foul",
    Stab(Stab) = "stab",
    ThrowTeammate(ThrowTeammate) = "throw-teammate",
    ThrowBomb(ThrowBomb) = "throw-bomb",
    BallAndChain(BallAndChain) = "ball-and-chain",
    KeepBlockDice(KeepBlockDice) = "keep-block-dice",
    TeamRerollBlock(TeamRerollBlock) = "team-reroll-block",
    ProRerollBlock(ProRerollBlock) = "pro-reroll-block",
    BrawlerRerollBlock(BrawlerRerollBlock) = "brawler-reroll-block",
    VeteranRerollBlock(VeteranRerollBlock) = "veteran-reroll-block",
    SpecialAction(SpecialActionUse) = "special-action",
    EndActivation(EndActivation) = "end-activation",
    EndTurn(Nothing) = "end-turn",
    AwardMvp(AwardMvp) = "award-mvp",
    AssignAwardedTouchdown(AssignAwardedTouchdown) = "assign-awarded-touchdown",
    ChooseBlockResult(ChooseBlockResult) = "choose-block-result",
    ChoosePushDirection(ChoosePushDirection) = "choose-push-direction",
    ChooseFollowUp(ChooseFollowUp) = "choose-follow-up",
    UseReroll(UseReroll) = "use-reroll",
    UseReaction(UseReaction) = "use-reaction",
    ChooseBiteTarget(ChooseBiteTarget) = "choose-bite-target",
    ChooseInterception(ChooseInterception) = "choose-interception",
    Touchback(Touchback) = "touchback",
    UseApothecary(UseApothecary) = "use-apothecary",
    ChooseInducement(ChooseInducement) = "choose-inducement",
    ChooseFoulAssists(ChooseFoulAssists) = "choose-foul-assists",
    MoveReserve(MoveReserve) = "move-reserve",
    KeepReserves(Nothing) = "keep-reserves",
    LendAssists(LendAssists) = "lend-assists",
    OfferInducements(Nothing) = "offer-inducements",
    SelectInducement(SelectInducement) = "select-inducement",
    RemoveInducement(RemoveInducement) = "remove-inducement",
    ConfirmInducements(ConfirmInducements) = "confirm-inducements",
    State(Nothing) = "state",
    LegalActions(LegalActions) = "legal-actions",
});

impl Command {
    #[must_use]
    pub const fn replies_to(&self) -> Option<&'static str> {
        match self {
            Self::ChooseBlockResult(_)
            | Self::KeepBlockDice(_)
            | Self::TeamRerollBlock(_)
            | Self::ProRerollBlock(_)
            | Self::BrawlerRerollBlock(_)
            | Self::VeteranRerollBlock(_) => Some("block-dice"),
            Self::ChoosePushDirection(_) => Some("push-direction"),
            Self::ChooseFollowUp(_) => Some("follow-up"),
            Self::UseReroll(_) => Some("reroll"),
            Self::UseReaction(_) => Some("reaction"),
            Self::ChooseBiteTarget(_) => Some("bite-target"),
            Self::ChooseInterception(_) => Some("interception"),
            Self::Touchback(_) => Some("touchback"),
            Self::UseApothecary(_) => Some("apothecary"),
            Self::ChooseInducement(_) => Some("inducement-choice"),
            Self::ChooseFoulAssists(_) => Some("foul-assists"),
            Self::MoveReserve(_) | Self::KeepReserves(_) => Some("reserve-move"),
            Self::LendAssists(_) => Some("cross-assist"),
            Self::KickoffSelectPlayer(_)
            | Self::KickoffPlacePlayer(_)
            | Self::KickoffConfirm(_)
            | Self::KickoffSkip(_) => Some("kickoff-event"),
            Self::CoinFlip(_) | Self::ReadyWeather(_) | Self::StartSetup(_) | Self::PlacePlayer(_)
            | Self::RemovePlayer(_) | Self::SwapPlayers(_) | Self::ApplyFormation(_) | Self::SetupConcession(_)
            | Self::ConfirmSetup(_) | Self::SelectKicker(_) | Self::KickBall(_) | Self::KickoffMovePlayer(_)
            | Self::KickoffReselect(_) | Self::DeclareAction(_) | Self::CancelAction(_) | Self::Move(_)
            | Self::Fumblerooski(_) | Self::Jump(_) | Self::StandUp(_) | Self::Block(_)
            | Self::MultipleBlock(_) | Self::Pass(_) | Self::Punt(_) | Self::Handoff(_)
            | Self::Foul(_) | Self::Stab(_) | Self::ThrowTeammate(_) | Self::ThrowBomb(_)
            | Self::BallAndChain(_) | Self::SpecialAction(_) | Self::EndActivation(_) | Self::EndTurn(_)
            | Self::AwardMvp(_) | Self::AssignAwardedTouchdown(_) | Self::OfferInducements(_)
            | Self::SelectInducement(_) | Self::RemoveInducement(_) | Self::ConfirmInducements(_)
            | Self::State(_) | Self::LegalActions(_) => None,
        }
    }
}
