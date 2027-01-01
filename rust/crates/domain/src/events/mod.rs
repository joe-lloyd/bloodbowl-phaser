mod ball;
mod block;
mod kickoff;
mod match_events;
mod page;
mod plan;
mod ui;

use alloc::{boxed::Box, string::String};

use crate::{
    ids::{PlayerId, TeamId},
    json::Json,
    state::{kick::KickResolution, player::Player, questions::Question, setup::SetupTeam},
};

pub use ball::{
    BallHitWall, BallKicked, BallPickup, BallPlaced, BallScattered, BallThrownIn, BombExploded,
    BombThrown, CatchSucceeded, Fumbler, InterceptionAttempted, InterceptionFailed,
    InterceptionResponse, PassAction, PassApproach, PassAttempted, PassCompleted, PassDeclared,
    PassFumbled, PassIntercepted, PlayerThrowGesture, ThrowTeammateLanded,
};
pub use block::{
    ArmorRolled, BlockAnalysis, BlockDialog, BlockResultChosen, BlockResultSelected, BlockRollData,
    BrawlerRerollBlockDie, CasualtyCause, CrowdAttacks, FollowUpPrompt, FollowUpResponse,
    InjuryResult, InjuryRolled, KeepBlockDice, KoRecoveryRolled, PlayerCasualtyInflicted,
    PlayerClimbedOutOfPit, PlayerFellIntoPit, PlayerKilled, PlayerKnockedDown,
    PlayerPushedIntoCrowd, PlayerPushedIntoWall, ProRerollBlockDie, PushTier, ResumeBallAndChain,
    ResumeBlitzMove, RollBlockDice, SelectPushDirection, ShownBlockAnalysis, TeamRerollBlock,
    VeteranRerollBlock,
};
pub use kickoff::{
    BallFlight, CrowdTakesBall, DriveEffectExpired, DriveEffectGranted,
    KickoffAirbornePositionChanged, KickoffBallLanding, KickoffEventStepResolved,
    KickoffEventStepStarted, KickoffSequenceCompleted, KickoffTableReady, KickoffTableRolled,
    KickoffTurnEnded, KickoffTurnStarted, PresentationAcknowledged, PuntDeclared, TouchbackAwarded,
    WeatherReady,
};
pub use match_events::{
    ActionModeChanged, ActionMustBeRedeclared, ActionResolved, ActivationRollPassed,
    AwardedTouchdownAssigned, CameraChooseNextPlayer, CameraReset, CameraShowTeam, CameraState,
    CameraStateChanged, CameraTrackBall, CoinFlip, DecisionResolved, DodgeStep, DriveEndReason,
    DriveEnded, FollowUpData, FoulKick, GameStateChanged, MvpAwarded, PhaseChanged, PitchCue,
    PlacementInvalid, PlayerMoved, PlayerMovedInAction, PlayerPlaced, PlayerSelected,
    PlayerStepHeld, PlayerStepStarted, PlayerStoodUp, PlayersSwapped, PointsAwarded, PointsReason,
    PushedBy, RazzleDazzleSecondAction, RefereeArgued, RefereeBribed, RefereeCall, RefereeCause,
    RefereeOutcome, RefereeScene, RefereeVerdict, RerollUsed, Rolled, SetupConcessionOffered,
    SetupConcessionResolved, SkillOutcome, SkillTriggered, Touchdown, TurnDataUpdated, TurnEnded,
    TurnStarted, Turnover,
};
pub use page::{
    DiceInAir, LoadProgress, MatchMoment, OtherCoachMoveResolved, PitchReady, PitchWeather,
    RemoteSelectionChanged, ShowOtherCoachMove, ShowOtherCoachTarget,
};
pub use plan::{
    ActionPlan, Anchor, FinishPick, PlanChoice, PlanOption, PlanRoll, PlanRollKind, PlanStage,
    PreviewLine, RerollableRoll, RollLine, RoutePreview, RouteRollKind, StepId, TargetRollPreview,
};
pub use ui::{
    ActionSelected, ActionStep, ActiveTeam, Announce, AnnouncementKind, ApothecaryResponse,
    CoinFlipComplete, ConfirmationResult, FormationsUpdated, LogEntry, LogEntryCategory,
    MovementHalf, NetworkCommandRejected, PadBoardCommand, PickFinish, PromptRoll, PromptRollType,
    ReactionResponse, RequestConfirmation, RerollResponse, SetupAction, ShowSetupControls,
    StartCoinFlip, StartWeather, StepPrompt, StepSelected, SyncBoard, UiTurnover,
    UpdateActionSteps, WizardTargeting,
};

macro_rules! events {
    (
        units { $($unit:ident = $unit_word:literal),+ $(,)? }
        carries { $($carry:ident($carry_type:ty) = $carry_word:literal),* $(,)? }
    ) => {
        #[derive(Clone, Debug, PartialEq)]
        pub enum Event {
            $($unit,)+
            $($carry($carry_type),)*
        }

        impl Event {
            pub const NAMES: &'static [&'static str] = &[$($unit_word,)+ $($carry_word,)*];

            #[must_use]
            pub const fn name(&self) -> &'static str {
                match self {
                    $(Self::$unit => $unit_word,)+
                    $(Self::$carry(_) => $carry_word,)*
                }
            }

            #[must_use]
            pub fn data(&self, names: &$crate::wire::Names) -> Option<$crate::json::Json> {
                match self {
                    $(Self::$unit)|+ => None,
                    $(Self::$carry(payload) => {
                        Some($crate::wire::Wire::to_json(payload, names)).filter(|data| *data != $crate::json::Json::Null)
                    })*
                }
            }

            pub fn read(
                (name, data): (&str, &$crate::json::Json),
                names: &$crate::wire::Names,
            ) -> $crate::wire::Read<Option<Self>> {
                match name {
                    $($unit_word => Ok(Some(Self::$unit)),)+
                    $($carry_word => $crate::wire::Wire::from_json(data, names).map(Self::$carry).map(Some),)*
                    _ => Ok(None),
                }
            }
        }
    };
}

events! {
    units {
        ReadyToStart = "readyToStart",
        KickoffStarted = "kickoffStarted",
        MatchSppApplied = "matchSppApplied",
        RefreshBoard = "refreshBoard",
        KickoffEventStepChanged = "kickoffEventStepChanged",
        CancelAction = "ui:cancelAction",
        EndActivation = "ui:endActivation",
        GoMovePlan = "ui:goMovePlan",
        ClearMovePlan = "ui:clearMovePlan",
        WeatherComplete = "ui:weatherComplete",
        RequestWeatherState = "ui:requestWeatherState",
        HideSetupControls = "ui:hideSetupControls",
        SkipDriveSequence = "ui:skipDriveSequence",
        BlockRollCancelled = "ui:blockRollCancelled",
        HidePlayerInfo = "ui:hidePlayerInfo",
        RequestCoinFlipState = "ui:requestCoinFlipState",
    }
    carries {
        PhaseChanged(PhaseChanged) = "phaseChanged",
        SetupConfirmed(TeamId) = "setupConfirmed",
        TurnStarted(TurnStarted) = "turnStarted",
        TurnEnded(TurnEnded) = "turnEnded",
        ActionResolved(ActionResolved) = "actionResolved",
        RazzleDazzleSecondAction(RazzleDazzleSecondAction) = "razzleDazzleSecondAction",
        ActionMustBeRedeclared(ActionMustBeRedeclared) = "actionMustBeRedeclared",
        TurnDataUpdated(TurnDataUpdated) = "turnDataUpdated",
        PlayerPlaced(PlayerPlaced) = "playerPlaced",
        PlayerRemoved(PlayerId) = "playerRemoved",
        PlayersSwapped(PlayersSwapped) = "playersSwapped",
        PlayerMoved(PlayerMoved) = "playerMoved",
        PlayerStepStarted(PlayerStepStarted) = "playerStepStarted",
        PlayerStepHeld(PlayerStepHeld) = "playerStepHeld",
        PlayerActivated(PlayerId) = "playerActivated",
        PlayerSelected(PlayerSelected) = "playerSelected",
        PlayerDeselected(PlayerId) = "playerDeselected",
        PlacementInvalid(PlacementInvalid) = "placementInvalid",
        SetupRestrictionsUpdated(SetupTeam) = "setupRestrictionsUpdated",
        SetupConcessionOffered(SetupConcessionOffered) = "setupConcessionOffered",
        SetupConcessionResolved(SetupConcessionResolved) = "setupConcessionResolved",
        PlayerStatusChanged(Box<Player>) = "playerStatusChanged",
        Turnover(Turnover) = "turnover",
        BlockDiceKept(BlockRollData) = "blockDiceKept",
        BlockDiceRolled(BlockRollData) = "blockDiceRolled",
        BlockResultChosen(BlockResultChosen) = "blockResultChosen",
        ArmorRolled(ArmorRolled) = "armorRolled",
        InjuryRolled(InjuryRolled) = "injuryRolled",
        PlayerKnockedDown(PlayerKnockedDown) = "playerKnockedDown",
        PlayerCasualtyInflicted(PlayerCasualtyInflicted) = "playerCasualtyInflicted",
        PlayerKilled(PlayerKilled) = "playerKilled",
        PlayerStoodUp(PlayerStoodUp) = "playerStoodUp",
        PlayerThrowGesture(PlayerThrowGesture) = "playerThrowGesture",
        SkillTriggered(SkillTriggered) = "skillTriggered",
        ActivationRollPassed(ActivationRollPassed) = "activationRollPassed",
        RerollUsed(RerollUsed) = "rerollUsed",
        RefereeCall(RefereeCall) = "refereeCall",
        DecisionRequested(Question) = "decisionRequested",
        DecisionResolved(DecisionResolved) = "decisionResolved",
        Touchdown(Touchdown) = "touchdown",
        PointsAwarded(PointsAwarded) = "pointsAwarded",
        BallPlaced(BallPlaced) = "ballPlaced",
        BallKicked(BallKicked) = "ballKicked",
        KickoffAirbornePositionChanged(KickoffAirbornePositionChanged) = "kickoffAirbornePositionChanged",
        KickoffBallLanding(KickoffBallLanding) = "kickoffBallLanding",
        KickoffSequenceCompleted(KickoffSequenceCompleted) = "kickoffSequenceCompleted",
        KickoffResult(KickResolution) = "kickoffResult",
        KickoffTableReady(KickoffTableReady) = "kickoffTableReady",
        KickoffTableRolled(KickoffTableRolled) = "kickoffTableRolled",
        KickoffEventStepStarted(KickoffEventStepStarted) = "kickoffEventStepStarted",
        KickoffEventStepResolved(KickoffEventStepResolved) = "kickoffEventStepResolved",
        KickoffTurnStarted(KickoffTurnStarted) = "kickoffTurnStarted",
        KickoffTurnEnded(KickoffTurnEnded) = "kickoffTurnEnded",
        DriveEffectGranted(DriveEffectGranted) = "driveEffectGranted",
        DriveEffectExpired(DriveEffectExpired) = "driveEffectExpired",
        KoRecoveryRolled(KoRecoveryRolled) = "koRecoveryRolled",
        TouchbackAwarded(TouchbackAwarded) = "touchbackAwarded",
        CrowdAttacks(CrowdAttacks) = "crowdAttacks",
        PlayerPushedIntoCrowd(PlayerPushedIntoCrowd) = "playerPushedIntoCrowd",
        PlayerPushedIntoWall(PlayerPushedIntoWall) = "playerPushedIntoWall",
        PlayerFellIntoPit(PlayerFellIntoPit) = "playerFellIntoPit",
        PlayerClimbedOutOfPit(PlayerClimbedOutOfPit) = "playerClimbedOutOfPit",
        BallHitWall(BallHitWall) = "ballHitWall",
        CrowdTakesBall(CrowdTakesBall) = "crowdTakesBall",
        FoulKick(FoulKick) = "foulKick",
        BallFlight(BallFlight) = "ballFlight",
        BallThrownIn(BallThrownIn) = "ballThrownIn",
        DriveEnded(DriveEnded) = "driveEnded",
        BallPickup(BallPickup) = "ballPickup",
        WeatherChanged(String) = "weatherChanged",
        WeatherReady(WeatherReady) = "weatherReady",
        DiceRoll(Rolled) = "diceRoll",
        GameStateRestored(Json) = "gameStateRestored",
        PitchCue(PitchCue) = "ui:pitchCue",
        PuntDeclared(PuntDeclared) = "puntDeclared",
        PresentationAcknowledged(PresentationAcknowledged) = "ui:presentationAcknowledged",
        PassDeclared(PassDeclared) = "passDeclared",
        PassApproach(PassApproach) = "passApproach",
        PassAttempted(PassAttempted) = "passAttempted",
        PassCompleted(PassCompleted) = "passCompleted",
        PassFumbled(PassFumbled) = "passFumbled",
        InterceptionAttempted(InterceptionAttempted) = "interceptionAttempted",
        PassIntercepted(PassIntercepted) = "passIntercepted",
        ThrowTeammateLanded(ThrowTeammateLanded) = "throwTeammateLanded",
        MvpAwarded(MvpAwarded) = "mvpAwarded",
        AwardedTouchdownAssigned(AwardedTouchdownAssigned) = "awardedTouchdownAssigned",
        InterceptionFailed(InterceptionFailed) = "interceptionFailed",
        CatchSucceeded(CatchSucceeded) = "catchSucceeded",
        BallScattered(BallScattered) = "ballScattered",
        BombThrown(BombThrown) = "bombThrown",
        BombExploded(BombExploded) = "bombExploded",
        ActionModeChanged(ActionModeChanged) = "game:actionModeChanged",
        PlayerMovedInAction(PlayerMovedInAction) = "game:playerMovedInAction",
        CameraTrackBall(CameraTrackBall) = "camera:trackBall",
        CameraReset(CameraReset) = "camera:reset",
        CameraShowTeam(CameraShowTeam) = "camera:showTeam",
        CameraChooseNextPlayer(CameraChooseNextPlayer) = "camera:chooseNextPlayer",
        CameraStateChanged(CameraStateChanged) = "camera:stateChanged",
        ActionSelected(ActionSelected) = "ui:actionSelected",
        StartWeather(StartWeather) = "ui:startWeather",
        StartCoinFlip(StartCoinFlip) = "ui:startCoinFlip",
        CoinFlipComplete(CoinFlipComplete) = "ui:coinFlipComplete",
        ShowSetupControls(ShowSetupControls) = "ui:showSetupControls",
        SyncBoard(Option<SyncBoard>) = "ui:syncBoard",
        NetworkCommandRejected(NetworkCommandRejected) = "network:commandRejected",
        SetupComplete(bool) = "ui:setupcomplete",
        SetupAction(SetupAction) = "ui:setupAction",
        FormationsUpdated(FormationsUpdated) = "ui:formationsUpdated",
        Notification(String) = "ui:notification",
        GameLog(String) = "ui:gameLog",
        LogEntry(LogEntry) = "ui:logEntry",
        Announce(Announce) = "ui:announce",
        RequestConfirmation(RequestConfirmation) = "ui:requestConfirmation",
        ConfirmationResult(ConfirmationResult) = "ui:confirmationResult",
        BlockResultSelected(BlockResultSelected) = "ui:blockResultSelected",
        UiTurnover(UiTurnover) = "ui:turnover",
        ShowPlayerInfo(PlayerId) = "ui:showPlayerInfo",
        BlockDialog(BlockDialog) = "ui:blockDialog",
        RollBlockDice(RollBlockDice) = "ui:rollBlockDice",
        SelectPushDirection(SelectPushDirection) = "ui:selectPushDirection",
        FollowUpPrompt(FollowUpPrompt) = "ui:followUpPrompt",
        FollowUpResponse(FollowUpResponse) = "ui:followUpResponse",
        RerollResponse(RerollResponse) = "ui:rerollResponse",
        ReactionResponse(ReactionResponse) = "ui:reactionResponse",
        InterceptionResponse(InterceptionResponse) = "ui:interceptionResponse",
        ApothecaryResponse(ApothecaryResponse) = "ui:apothecaryResponse",
        RoutePreview(Option<RoutePreview>) = "ui:routePreview",
        TargetRollPreview(Option<TargetRollPreview>) = "ui:targetRollPreview",
        ActionPlan(Option<ActionPlan>) = "ui:actionPlan",
        PickFinish(PickFinish) = "ui:pickFinish",
        PassAimed(Option<StepPrompt>) = "ui:passAimed",
        UpdateActionSteps(UpdateActionSteps) = "ui:updateActionSteps",
        ResumeBlitzMove(ResumeBlitzMove) = "ui:resumeBlitzMove",
        WizardTargeting(WizardTargeting) = "ui:wizardTargeting",
        ResumeBallAndChain(ResumeBallAndChain) = "ui:resumeBallAndChain",
        Pad(PadBoardCommand) = "ui:pad",
        KeepBlockDice(KeepBlockDice) = "ui:keepBlockDice",
        TeamRerollBlock(TeamRerollBlock) = "ui:teamRerollBlock",
        ProRerollBlockDie(ProRerollBlockDie) = "ui:proRerollBlockDie",
        BrawlerRerollBlockDie(BrawlerRerollBlockDie) = "ui:brawlerRerollBlockDie",
        VeteranRerollBlock(VeteranRerollBlock) = "ui:veteranRerollBlock",
        StepSelected(StepSelected) = "ui:stepSelected",
        CoinFlip(CoinFlip) = "headless:coinFlip",
        GameStateChanged(GameStateChanged) = "game:stateChanged",
        DiceInAir(DiceInAir) = "ui:diceInAir",
        PresentMoment(Option<MatchMoment>) = "ui:presentMoment",
        LoadProgress(LoadProgress) = "ui:loadProgress",
        PitchReady(PitchReady) = "ui:pitchReady",
        PitchSpeaker(Option<PlayerId>) = "ui:pitchSpeaker",
        PitchWeather(PitchWeather) = "ui:pitchWeather",
        RemoteSelectionChanged(RemoteSelectionChanged) = "remoteSelectionChanged",
        ShowOtherCoachMove(ShowOtherCoachMove) = "ui:showOtherCoachMove",
        OtherCoachMoveResolved(OtherCoachMoveResolved) = "ui:otherCoachMoveResolved",
        ShowOtherCoachTarget(ShowOtherCoachTarget) = "ui:showOtherCoachTarget",
        ShowInfo(Json) = "ui:showInfo",
    }
}
