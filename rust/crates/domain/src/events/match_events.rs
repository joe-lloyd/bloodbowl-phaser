use alloc::{boxed::Box, string::String, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    json::Json,
    square::Square,
    state::{
        player::Player,
        questions::RerollSource,
        turn::Spend,
        words::{Action, BlockReplacement, Phase, SubPhase},
    },
    wire::{record, tagged, wire_words},
    words::words,
};

words!(PointsReason {
    Touchdown = "touchdown", Interception = "interception", Casualty = "casualty", Completion = "completion",
    Ko = "ko", CrowdSurf = "crowd-surf", PickUp = "pick-up", HandOff = "hand-off", Stun = "stun",
});

words!(DriveEndReason { Touchdown = "touchdown", Halftime = "halftime" });

words!(SkillOutcome { Passed = "passed", Failed = "failed", Used = "used" });

words!(RefereeCause { Foul = "foul", SecretWeapon = "secret-weapon" });

words!(RefereeVerdict { Swayed = "swayed", Bribed = "bribed", SentOff = "sent-off" });

words!(CameraState { Neutral = "neutral", Active = "active" });

words!(PitchCue { Contact = "contact", Land = "land", Throw = "throw", LongThrow = "longThrow", Bounce = "bounce", Whistle = "whistle" });

wire_words!(
    PointsReason,
    DriveEndReason,
    SkillOutcome,
    RefereeCause,
    RefereeVerdict,
    CameraState,
    PitchCue
);

record!(Rolled {
    roll_type: String = "rollType", dice_type: String = "diceType", value: Json = "value", total: i32 = "total",
    description: String = "description", result_state: String = "resultState", team: Option<TeamId> = "teamId" as maybe,
    context: Option<Json> = "context" as maybe, seed: Option<i64> = "seed" as maybe,
});

record!(CoinFlip {
    kicking_team: TeamId = "kickingTeamId"
});

record!(DecisionResolved { kind: String = "type", result: Option<String> = "result" as maybe });

record!(PhaseChanged {
    phase: Phase = "phase", sub_phase: Option<SubPhase> = "subPhase" as maybe,
    active_team: Option<TeamId> = "activeTeamId" as maybe,
});

record!(TurnStarted {
    team: TeamId = "teamId", turn_number: i32 = "turnNumber", is_half2: bool = "isHalf2",
    extra_time: Option<bool> = "extraTime" as maybe, activated: Json = "activatedPlayerIds", spend: Spend = "spend",
    has_thrown_team_mate: bool = "hasThrownTeamMate", has_kicked_team_mate: bool = "hasKickedTeamMate",
    has_thrown_bomb: bool = "hasThrownBomb", has_punted: Option<bool> = "hasPunted" as maybe,
    has_secured_ball: Option<bool> = "hasSecuredBall" as maybe,
    ends_after_activation: Option<bool> = "endsAfterActivation" as maybe,
    scoring_teams: Option<Vec<TeamId>> = "scoringTeamIds" as maybe, movement_used: Json = "movementUsed",
});

record!(TurnEnded {
    team: TeamId = "teamId"
});

record!(ActionResolved {
    player: PlayerId = "playerId"
});

record!(RazzleDazzleSecondAction {
    player: PlayerId = "playerId"
});

record!(ActionMustBeRedeclared {
    player: PlayerId = "playerId"
});

record!(TurnDataUpdated {
    spend: Spend = "spend"
});

record!(PlayerPlaced {
    player: PlayerId = "playerId",
    x: i32 = "x",
    y: i32 = "y"
});

record!(PlayersSwapped {
    player1: PlayerId = "player1Id",
    player2: PlayerId = "player2Id"
});

record!(FollowUpData {
    attacker: PlayerId = "attackerId",
    target: Square = "targetSquare"
});

record!(PushedBy {
    by: PlayerId = "by",
    blocked: bool = "blocked"
});

record!(DodgeStep {
    marker: PlayerId = "markerId",
    failed: bool = "failed"
});

record!(PlayerMoved {
    player: PlayerId = "playerId", from: Square = "from", to: Square = "to",
    path: Option<Vec<Square>> = "path" as maybe, follow_up: Option<FollowUpData> = "followUpData" as maybe,
    awaits_follow_up: Option<bool> = "awaitsFollowUp" as maybe, pushed: Option<PushedBy> = "pushed" as maybe,
    ball_from: Option<Square> = "ballFrom" as maybe, ball_path: Option<Vec<Square>> = "ballPath" as maybe,
    thrown: Option<bool> = "thrown" as maybe, jumped: Option<bool> = "jumped" as maybe,
    dodge: Option<DodgeStep> = "dodge" as maybe, spill: Option<bool> = "spill" as maybe,
    presentation_id: Option<String> = "presentationId" as maybe,
});

record!(PlayerStepStarted {
    player: PlayerId = "playerId",
    to: Square = "to"
});

record!(PlayerStepHeld {
    player: PlayerId = "playerId"
});

record!(PlayerSelected { player: Option<Box<Player>> = "player" });

record!(PlacementInvalid {
    player: PlayerId = "playerId",
    x: i32 = "x",
    y: i32 = "y",
    reason: String = "reason"
});

record!(SetupConcessionOffered {
    team: TeamId = "teamId",
    available_player_count: i32 = "availablePlayerCount"
});

record!(SetupConcessionResolved {
    team: TeamId = "teamId",
    conceded: bool = "conceded",
    penalty_free: bool = "penaltyFree"
});

record!(Turnover {
    team: TeamId = "teamId"
});

record!(SkillTriggered {
    player: PlayerId = "playerId", skill: String = "skill", effect: String = "effect",
    outcome: Option<SkillOutcome> = "outcome" as maybe,
});

record!(ActivationRollPassed {
    player: PlayerId = "playerId",
    skill: String = "skill"
});

record!(RefereeScene {
    player: PlayerId = "playerId",
    team: TeamId = "teamId",
    cause: RefereeCause = "cause",
    presentation_id: String = "presentationId",
});

record!(RefereeArgued {
    player: PlayerId = "playerId", team: TeamId = "teamId", cause: RefereeCause = "cause",
    rolls: Vec<i32> = "rolls", swayed: bool = "swayed", presentation_id: String = "presentationId",
});

record!(RefereeBribed {
    player: PlayerId = "playerId",
    team: TeamId = "teamId",
    cause: RefereeCause = "cause",
    roll: i32 = "roll",
    works: bool = "works",
    presentation_id: String = "presentationId",
});

record!(RefereeOutcome {
    player: PlayerId = "playerId",
    team: TeamId = "teamId",
    cause: RefereeCause = "cause",
    result: RefereeVerdict = "result",
    presentation_id: String = "presentationId",
});

tagged!(RefereeCall by "step" {
    Called(RefereeScene) = "called",
    Arguing(RefereeScene) = "arguing",
    Argued(RefereeArgued) = "argued",
    Bribing(RefereeScene) = "bribing",
    Bribed(RefereeBribed) = "bribed",
    Outcome(RefereeOutcome) = "outcome",
});

impl RefereeCall {
    #[must_use]
    pub fn presentation_id(&self) -> &str {
        match self {
            Self::Called(scene) | Self::Arguing(scene) | Self::Bribing(scene) => {
                &scene.presentation_id
            }
            Self::Argued(argued) => &argued.presentation_id,
            Self::Bribed(bribed) => &bribed.presentation_id,
            Self::Outcome(outcome) => &outcome.presentation_id,
        }
    }
}

record!(FoulKick {
    player: PlayerId = "playerId",
    target: PlayerId = "targetId",
    presentation: String = "presentationId",
});

record!(RerollUsed {
    player: PlayerId = "playerId", source: RerollSource = "source", roll_kind: String = "rollKind",
    skill: Option<String> = "skill" as maybe, before: Json = "before", after: Json = "after",
});

record!(PlayerStoodUp {
    player: PlayerId = "playerId",
    cost: i32 = "cost"
});

record!(Touchdown { team: TeamId = "teamId", score: i32 = "score", scorer: Option<PlayerId> = "scorerId" as maybe });

record!(PointsAwarded {
    team: TeamId = "teamId",
    player: PlayerId = "playerId",
    reason: PointsReason = "reason",
    points: i32 = "points",
    total: i32 = "total",
});

record!(DriveEnded { reason: DriveEndReason = "reason", next_kicking_team: Option<TeamId> = "nextKickingTeamId" });

record!(MvpAwarded {
    team: TeamId = "teamId",
    player: PlayerId = "playerId",
    roll: i32 = "roll"
});

record!(AwardedTouchdownAssigned {
    team: TeamId = "teamId",
    player: PlayerId = "playerId"
});

record!(ActionModeChanged {
    player: PlayerId = "playerId", action: Action = "action",
    block_replacement: Option<BlockReplacement> = "blockReplacement" as maybe, auto_select_move: bool = "autoSelectMove",
});

record!(PlayerMovedInAction {
    player: PlayerId = "playerId"
});

record!(GameStateChanged {
    state: Json = "state"
});

record!(CameraChooseNextPlayer {
    team: TeamId = "teamId",
    player: PlayerId = "playerId"
});

record!(CameraTrackBall { player: Option<PlayerId> = "playerId" as maybe, animation_duration: Json = "animationDuration" });

record!(CameraReset { duration: Option<Json> = "duration" as maybe });

record!(CameraShowTeam {
    team: TeamId = "teamId"
});

record!(CameraStateChanged {
    state: CameraState = "state",
    duration: Json = "duration"
});
