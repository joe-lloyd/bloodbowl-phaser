use alloc::{string::String, vec::Vec};

use crate::{ids::PlayerId, json::Json, square::Square, wire::record};

record!(DiceInAir {
    count: i32 = "count",
    thrown: i32 = "thrown",
    landed_through: i32 = "landedThrough"
});

record!(MatchMoment {
    kind: String = "kind", headline: Option<String> = "headline" as maybe,
    subtitle: Option<String> = "subtitle" as maybe, reason: Option<String> = "reason" as maybe,
});

record!(LoadProgress {
    progress: Json = "progress"
});

record!(PitchReady {
    pitch: String = "pitch",
    lighting: String = "lighting"
});

record!(PitchWeather { shelter: Option<String> = "shelter" });

record!(RemoteSelectionChanged { player: Option<PlayerId> = "playerId" });

record!(ShowOtherCoachMove { from: Square = "from", path: Vec<Square> = "path", ma: i32 = "ma" });

record!(OtherCoachMoveResolved {
    player: PlayerId = "playerId"
});

record!(ShowOtherCoachTarget { tone: String = "tone", targets: Vec<Square> = "targets" });
