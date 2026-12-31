use alloc::{string::String, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    square::Square,
    state::kick::KickoffEvent,
    wire::record,
};

record!(TouchbackAwarded {
    team: TeamId = "teamId"
});

record!(KickoffTableReady {
    presentation_id: String = "presentationId",
    kicking_team: TeamId = "kickingTeamId"
});

record!(KickoffTableRolled {
    presentation_id: String = "presentationId",
    roll: i32 = "roll",
    event: KickoffEvent = "event"
});

record!(KickoffEventStepStarted {
    event: KickoffEvent = "event", team: TeamId = "teamId", selection_limit: i32 = "selectionLimit",
    landing_square: Option<Square> = "landingSquare" as maybe,
});

record!(KickoffEventStepResolved {
    event: KickoffEvent = "event",
    team: TeamId = "teamId",
    skipped: bool = "skipped"
});

record!(KickoffTurnStarted {
    event: KickoffEvent = "event",
    team: TeamId = "teamId"
});

record!(KickoffTurnEnded {
    event: KickoffEvent = "event"
});

record!(DriveEffectGranted {
    team: TeamId = "teamId",
    effect: String = "effect",
    detail: String = "detail"
});

record!(DriveEffectExpired {
    team: TeamId = "teamId",
    effect: String = "effect",
    detail: String = "detail"
});

record!(WeatherReady { teams: Vec<TeamId> = "teamIds" });

record!(PuntDeclared {
    player: PlayerId = "playerId",
    presentation_id: String = "presentationId",
    from: Square = "from",
    direction: Square = "direction",
    distance: i32 = "distance",
    landing: Square = "landing",
    into_crowd: bool = "intoCrowd",
});

record!(PresentationAcknowledged { id: String = "id" });

record!(KickoffAirbornePositionChanged {
    x: i32 = "x",
    y: i32 = "y"
});

record!(KickoffBallLanding { landing_square: Option<Square> = "landingSquare", is_touchback: bool = "isTouchback" });

record!(KickoffSequenceCompleted {
    is_touchback: bool = "isTouchback"
});

record!(CrowdTakesBall {
    from: Square = "from",
    exit: Option<Square> = "exit" as maybe,
    presentation: String = "presentationId"
});

record!(BallFlight {
    kind: String = "kind", from: Option<Square> = "from", via: Vec<Square> = "via", to: Square = "to",
    presentation: String = "presentationId",
});
