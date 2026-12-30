use alloc::vec::Vec;

use crate::{
    ids::{PlayerId, TeamId},
    square::Square,
    state::words::{
        Action, BlockReplacement, DriveCondition, Ending, Half, TeamMateMode, WideZone,
    },
    table::Table,
    wire::record,
};

pub type BallId = u8;

record!(#[derive(Copy, Default, Eq, Hash)] BallSlot { at: Option<Square> = "at", is_stray: bool = "stray" as flag });

record!(#[derive(Default, Eq, Hash)] Spend {
    blitzed: Vec<TeamId> = "blitzed", fouled: Vec<TeamId> = "fouled", passes: i32 = "passes", hand_offs: i32 = "handOffs",
    passed_balls: Vec<BallId> = "passedBalls", handed_off_balls: Vec<BallId> = "handedOffBalls",
    thrown: Vec<PlayerId> = "thrownIds",
});

#[derive(Clone, Debug, Default, PartialEq, Hash)]
#[expect(
    clippy::struct_excessive_bools,
    reason = "each one is a separate fact about the turn in the save"
)]
pub struct Turn {
    pub team: Option<TeamId>,
    pub number: i32,
    pub is_half2: bool,
    pub extra_time: bool,
    pub activated: Vec<PlayerId>,
    pub spend: Spend,
    pub has_thrown_team_mate: bool,
    pub has_kicked_team_mate: bool,
    pub has_thrown_bomb: bool,
    pub has_punted: bool,
    pub has_secured_ball: bool,
    pub ends_after_activation: bool,
    pub scoring_teams: Option<Vec<TeamId>>,
    pub movement_used: Table<PlayerId, i32>,
}

record!(#[derive(Eq, Hash)] Razzle {
    actions: Vec<Action> = "actions", awaiting_second: Option<bool> = "awaitingSecond" as maybe,
    movement_before: Option<i32> = "movementBefore" as maybe,
});

record!(#[derive(Eq, Hash)] Active {
    player: PlayerId = "id", action: Option<Action> = "action",
    block_replacement: Option<BlockReplacement> = "blockReplacement" as maybe,
    block_replacement_used: Option<bool> = "blockReplacementUsed" as maybe,
    blitz_block_used: Option<bool> = "blitzBlockUsed" as maybe, committed: Option<bool> = "committed" as maybe,
    forced_block: Option<bool> = "forcedBlock" as maybe,
    activation_roll_started: Option<bool> = "activationRollStarted" as maybe,
    squig_rage_settled: Option<bool> = "squigRageSettled" as maybe,
    bloodlust_unsated: Option<bool> = "bloodlustUnsated" as maybe, grudge_match: Option<bool> = "grudgeMatch" as maybe,
    against: Option<TeamId> = "against" as maybe, team_mate_mode: Option<TeamMateMode> = "teamMateMode" as maybe,
    dropped_ball: Option<BallId> = "droppedBall" as maybe, razzle: Option<Razzle> = "razzleDazzle" as maybe,
    stalling: Option<bool> = "stalling" as maybe,
});

impl Active {
    #[must_use]
    pub const fn new(player: PlayerId, action: Option<Action>) -> Self {
        Self {
            player,
            action,
            block_replacement: None,
            block_replacement_used: None,
            blitz_block_used: None,
            committed: None,
            forced_block: None,
            activation_roll_started: None,
            squig_rage_settled: None,
            bloodlust_unsated: None,
            grudge_match: None,
            against: None,
            team_mate_mode: None,
            dropped_ball: None,
            razzle: None,
            stalling: None,
        }
    }
}

record!(#[derive(Hash)] LeaderRerolls { half: Half = "half", teams: Vec<TeamId> = "teamIds" });

record!(MatchResult {
    reason: Ending = "reason", conceding_team: Option<TeamId> = "concedingTeamId" as maybe,
    penalties: Option<Table<TeamId, i32>> = "penalties" as maybe,
});

record!(#[derive(Default, Hash)] DriveModifiers {
    ma: Option<i32> = "maModifier" as maybe, av: Option<i32> = "avModifier" as maybe,
    confined: Option<bool> = "confinedToReserves" as maybe, misses_turn: Option<i32> = "missesTurn" as maybe,
});

record!(
    #[derive(Hash)]
    OwedAssist {
        turn: i32 = "turn",
        used: bool = "used"
    }
);

record!(#[derive(Default, Hash)] DriveEffects {
    free_rerolls: Table<TeamId, i32> = "freeRerolls", owed_assists: Table<TeamId, OwedAssist> = "owedAssists",
    modifiers: Table<PlayerId, DriveModifiers> = "playerModifiers",
    conditions: Option<Vec<DriveCondition>> = "conditions" as maybe, flooded: Option<WideZone> = "floodedZone" as maybe,
});

record!(#[derive(Default, Hash)] TurnManagerState {
    counts: Table<TeamId, i32> = "turnCounts", drive_kicking_team: Option<TeamId> = "driveKickingTeamId",
    first_half_kicking_team: Option<TeamId> = "firstHalfKickingTeamId", turnover: bool = "turnoverInProgress",
    stunned_at_start: Option<Vec<PlayerId>> = "stunnedAtTurnStart" as maybe, rotation: Option<i32> = "rotation" as maybe,
});

record!(
    #[derive(Eq)]
    PlayerMatchStats {
        player: PlayerId = "playerId",
        team: TeamId = "teamId",
        participated: bool = "participated",
        completions: i32 = "completions",
        attempts: i32 = "attempts" as filled,
        superb_throws: i32 = "superbThrows",
        safe_landings: i32 = "safeLandings",
        interceptions: i32 = "interceptions",
        casualties: i32 = "casualties",
        kills: i32 = "kills" as filled,
        touchdowns: i32 = "touchdowns",
        mvps: i32 = "mvps",
        blocks: i32 = "blocks",
        yards: i32 = "yards",
        injuries_suffered: i32 = "injuriesSuffered",
        awarded_touchdown_spp: i32 = "awardedTouchdownSpp" as filled,
        spp_earned: i32 = "sppEarned",
    }
);

impl PlayerMatchStats {
    #[must_use]
    pub const fn empty(player: PlayerId, team: TeamId) -> Self {
        Self {
            player,
            team,
            participated: false,
            completions: 0,
            attempts: 0,
            superb_throws: 0,
            safe_landings: 0,
            interceptions: 0,
            casualties: 0,
            kills: 0,
            touchdowns: 0,
            mvps: 0,
            blocks: 0,
            yards: 0,
            injuries_suffered: 0,
            awarded_touchdown_spp: 0,
            spp_earned: 0,
        }
    }
}

record!(MatchStats {
    version: i32 = "version", progression: bool = "progressionEnabled", applied: bool = "applied",
    conceding_team: Option<TeamId> = "concedingTeamId" as maybe, players: Vec<PlayerMatchStats> = "players",
});
