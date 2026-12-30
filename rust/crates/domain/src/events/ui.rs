use alloc::{string::String, vec::Vec};

use super::plan::{FinishPick, StepId};
use crate::{
    ids::{PlayerId, TeamId},
    json::Json,
    state::{
        questions::{RerollSource, Spell},
        setup::SetupTeam,
        words::{Action, BlockReplacement, SubPhase, TeamMateMode},
    },
    wire::{record, tagged, wire_words},
    words::words,
};

words!(LogEntryCategory {
    Weather = "weather", Kickoff = "kickoff", Skill = "skill", Reroll = "reroll", Score = "score",
    Drive = "drive", Action = "action", Info = "info",
});

words!(AnnouncementKind {
    TeamIntro = "team-intro", Weather = "weather", TimeUp = "time-up", TurnStarted = "turn-started",
    Halftime = "halftime", FullTime = "full-time", Touchdown = "touchdown", KickoffResult = "kickoff-result",
    Casualty = "casualty", NextKicker = "next-kicker",
});

words!(MovementHalf { Jump = "jump", Standup = "standup" });

words!(PromptRollType {
    Dodge = "dodge", Jump = "jump", Rush = "rush", Barricade = "barricade", Pickup = "pickup",
    SecureBall = "secureBall", Pass = "pass", Catch = "catch", Armour = "armour",
});

wire_words!(
    LogEntryCategory,
    AnnouncementKind,
    MovementHalf,
    PromptRollType
);

record!(ActionSelected {
    action: Action = "action", player: PlayerId = "playerId",
    block_replacement: Option<BlockReplacement> = "blockReplacement" as maybe,
    razzle_dazzle: Option<bool> = "razzleDazzle" as maybe, half: Option<MovementHalf> = "half" as maybe,
    against: Option<TeamId> = "against" as maybe, team_mate_mode: Option<TeamMateMode> = "teamMateMode" as maybe,
});

record!(StartWeather {
    team1: TeamId = "team1",
    team2: TeamId = "team2"
});

record!(StartCoinFlip {
    team1: TeamId = "team1",
    team2: TeamId = "team2"
});

record!(CoinFlipComplete {
    kicking_team: TeamId = "kickingTeam",
    receiving_team: TeamId = "receivingTeam"
});

record!(ActiveTeam {
    id: TeamId = "id",
    name: String = "name"
});

record!(ShowSetupControls {
    sub_phase: SubPhase = "subPhase", active_team: ActiveTeam = "activeTeam",
    status: Option<SetupTeam> = "status" as maybe,
});

record!(SetupAction { action: String = "action", name: Option<String> = "name" as maybe });

record!(FormationsUpdated {
    formations: Json = "formations",
    is_team1: bool = "isTeam1"
});

record!(LogEntry {
    category: LogEntryCategory = "category", headline: String = "headline", detail: Option<String> = "detail" as maybe,
    roll: Option<Json> = "roll" as maybe, team: Option<TeamId> = "teamId" as maybe,
});

record!(Announce { kind: AnnouncementKind = "kind", headline: String = "headline", subtitle: Option<String> = "subtitle" as maybe });

record!(RequestConfirmation {
    action_id: String = "actionId", title: String = "title", message: String = "message",
    confirm_label: Option<String> = "confirmLabel" as maybe, cancel_label: Option<String> = "cancelLabel" as maybe,
    alternative_label: Option<String> = "alternativeLabel" as maybe, risky: Option<bool> = "risky" as maybe,
    chooser: Option<TeamId> = "chooserTeamId" as maybe, step: Option<StepPrompt> = "step" as maybe,
});

record!(ConfirmationResult {
    confirmed: bool = "confirmed", alternative: Option<bool> = "alternative" as maybe, action_id: String = "actionId",
});

record!(UiTurnover { team: TeamId = "teamId", reason: String = "reason", player_name: Option<String> = "playerName" as maybe });

record!(RerollResponse { accept: bool = "accept", source: Option<RerollSource> = "source" as maybe });

record!(ReactionResponse {
    accept: bool = "accept"
});

record!(ApothecaryResponse {
    accept: bool = "accept"
});

record!(PickFinish {
    pick: FinishPick = "pick"
});

record!(ActionStep { id: StepId = "id", label: String = "label", half: Option<MovementHalf> = "half" as maybe });

record!(UpdateActionSteps { current_step: String = "currentStepId", steps: Vec<ActionStep> = "steps" });

record!(WizardTargeting { spell: Option<Spell> = "spell" });

record!(StepSelected {
    step: String = "stepId"
});

record!(PadHeading {
    x: i32 = "x",
    y: i32 = "y"
});

record!(PadStep {
    heading: PadHeading = "heading"
});

record!(PadNone {});

record!(PadPlayer { by: i32 = "by" });

record!(PadLook {
    x: Json = "x",
    y: Json = "y"
});

record!(PadZoom {
    factor: Json = "factor"
});

tagged!(PadBoardCommand by "kind" {
    Step(PadStep) = "step",
    Press(PadNone) = "press",
    Back(PadNone) = "back",
    Sideline(PadNone) = "sideline",
    WholePitch(PadNone) = "whole-pitch",
    Sleep(PadNone) = "sleep",
    Player(PadPlayer) = "player",
    Look(PadLook) = "look",
    Zoom(PadZoom) = "zoom",
});

record!(NetworkCommandRejected {
    command_type: String = "commandType", player: Option<PlayerId> = "playerId" as maybe,
    action: Option<String> = "action" as maybe, reason: String = "reason",
});

record!(SyncBoard {
    positions: bool = "positions" as flag
});

record!(PromptRoll {
    kind: PromptRollType = "type",
    target: i32 = "target"
});

record!(StepPrompt { player: PlayerId = "playerId", rolls: Vec<PromptRoll> = "rolls" });
