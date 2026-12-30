use alloc::{string::String, vec::Vec};

use crate::{
    ids::PlayerId,
    json::Json,
    square::Square,
    state::words::TeamMateMode,
    wire::{Names, Read, Wire, record, wire_words},
    words::words,
};

words!(PassAction { Pass = "pass", Handoff = "handoff" });

wire_words!(PassAction);

record!(PlayerThrowGesture {
    player: PlayerId = "playerId",
    mode: TeamMateMode = "mode",
    dir: i32 = "dir"
});

record!(BallPickup {
    player: PlayerId = "playerId",
    success: bool = "success",
    roll: i32 = "roll",
    target: i32 = "target",
});

record!(PassDeclared {
    player: PlayerId = "playerId",
    target_x: i32 = "targetX",
    target_y: i32 = "targetY"
});

record!(PassApproach {
    presentation_id: Option<String> = "presentationId" as maybe, progress: Option<Json> = "progress" as maybe,
    player: PlayerId = "playerId", from: Square = "from", to: Square = "to", pass_type: String = "passType",
    accurate: bool = "accurate", final_position: Square = "finalPosition",
    scatter_path: Option<Vec<Square>> = "scatterPath" as maybe, until: Json = "until",
});

record!(PassAttempted {
    presentation_id: Option<String> = "presentationId" as maybe, progress: Option<Json> = "progress" as maybe,
    player: PlayerId = "playerId", from: Square = "from", to: Square = "to", pass_type: String = "passType",
    accurate: bool = "accurate", final_position: Square = "finalPosition",
    scatter_path: Option<Vec<Square>> = "scatterPath" as maybe,
});

impl PassApproach {
    #[must_use]
    pub fn of(flight: PassAttempted, until: Json) -> Self {
        let PassAttempted {
            presentation_id,
            progress,
            player,
            from,
            to,
            pass_type,
            accurate,
            ..
        } = flight;
        let PassAttempted {
            final_position,
            scatter_path,
            ..
        } = flight;
        Self {
            presentation_id,
            progress,
            player,
            from,
            to,
            pass_type,
            accurate,
            final_position,
            scatter_path,
            until,
        }
    }
}

record!(PassCompleted {
    player: PlayerId = "playerId",
    catcher: PlayerId = "catcherId",
    action: PassAction = "action",
    position: Square = "position",
});

record!(BombThrown {
    player: PlayerId = "playerId",
    from: Square = "from",
    to: Square = "to"
});

record!(BombExploded {
    x: i32 = "x",
    y: i32 = "y"
});

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fumbler {
    Player(PlayerId),
    Bounce,
}

impl Wire for Fumbler {
    fn to_json(&self, names: &Names) -> Json {
        match self {
            Self::Player(player) => player.to_json(names),
            Self::Bounce => Json::Text("bounce".into()),
        }
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        Ok(PlayerId::from_json(json, names).map_or(Self::Bounce, Self::Player))
    }
}

record!(PassFumbled {
    player: Fumbler = "playerId", position: Square = "position", bounce_position: Square = "bouncePosition",
    presentation_id: Option<String> = "presentationId" as maybe,
});

record!(InterceptionAttempted {
    passer: PlayerId = "passerId",
    interceptor: PlayerId = "interceptorId",
    modifier: i32 = "modifier",
});

record!(PassIntercepted {
    passer: PlayerId = "passerId",
    interceptor: PlayerId = "interceptorId",
    position: Square = "position"
});

record!(ThrowTeammateLanded {
    thrower: PlayerId = "throwerId",
    thrown: PlayerId = "thrownPlayerId",
    safe_landing: bool = "safeLanding",
    superb_throw: bool = "superbThrow",
});

record!(InterceptionFailed {
    passer: PlayerId = "passerId",
    interceptor: PlayerId = "interceptorId",
    roll: i32 = "roll"
});

record!(CatchSucceeded {
    player: PlayerId = "playerId",
    position: Square = "position"
});

record!(BallScattered {
    from: Square = "from",
    to: Square = "to",
    reason: String = "reason"
});

record!(InterceptionResponse { player: Option<PlayerId> = "playerId" as maybe });

record!(BallPlaced { x: i32 = "x", y: i32 = "y", awaits_follow_up: Option<bool> = "awaitsFollowUp" as maybe });

record!(BallThrownIn {
    from: Square = "from",
    to: Square = "to",
    distance: i32 = "distance"
});

record!(BallHitWall {
    from: Square = "from",
    wall: Square = "wall",
    to: Square = "to",
    distance: i32 = "distance"
});

record!(BallKicked {
    player: PlayerId = "playerId",
    target_x: i32 = "targetX",
    target_y: i32 = "targetY",
    direction: i32 = "direction",
    distance: i32 = "distance",
    final_x: i32 = "finalX",
    final_y: i32 = "finalY",
    is_touchback: bool = "isTouchback",
});
