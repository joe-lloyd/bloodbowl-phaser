use alloc::{string::String, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    state::words::{Concession, RestrictionId},
    table::Table,
    wire::record,
};

record!(WideZoneCount {
    top: i32 = "top",
    bottom: i32 = "bottom"
});

record!(Restriction {
    id: RestrictionId = "id", satisfied: bool = "satisfied", message: String = "message",
    summary: Option<String> = "summary" as maybe, wide_zones: Option<WideZoneCount> = "wideZones" as maybe,
    satisfiable: bool = "satisfiable",
});

record!(SwarmStatus {
    roll: i32 = "roll",
    maximum: i32 = "maximumAdditionalPlayers",
    additional: i32 = "additionalPlayerCount"
});

record!(SetupTeam {
    team: TeamId = "teamId", placed: i32 = "placedPlayerCount", required: i32 = "requiredPlayerCount",
    available: i32 = "availablePlayerCount", restrictions: Vec<Restriction> = "restrictions",
    can_confirm: bool = "canConfirm", concession: Concession = "concessionDecision",
    swarming: Option<SwarmStatus> = "swarming" as maybe,
});

record!(SwarmTeam { roll: i32 = "roll", base_players: Vec<PlayerId> = "basePlayerIds" });

record!(Swarming { pending: Vec<TeamId> = "pendingTeamIds", teams: Table<TeamId, SwarmTeam> = "teams" });

record!(Setup {
    kicking_team: Option<TeamId> = "kickingTeamId", receiving_team: Option<TeamId> = "receivingTeamId",
    current_team: Option<TeamId> = "currentTeamId", confirmed: Vec<TeamId> = "confirmedTeamIds",
    teams: Table<TeamId, SetupTeam> = "teams", swarming: Option<Swarming> = "swarming" as maybe,
});
