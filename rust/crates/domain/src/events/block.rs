use alloc::{string::String, vec::Vec};

use super::match_events::PushedBy;
use crate::{
    ids::{PlayerId, TeamId},
    square::Square,
    state::{
        player::Player,
        questions::{BlockDie, ChoiceStage},
        words::AfterPush,
    },
    wire::{record, wire_words},
    words::words,
};

words!(InjuryResult { Stunned = "Stunned", Ko = "KO", BadlyHurt = "Badly Hurt", SeriouslyHurt = "Seriously Hurt", Dead = "Dead" });

words!(CasualtyCause {
    Block = "block", Special = "special", Foul = "foul", Dodge = "dodge", Crowd = "crowd",
    LethalFlight = "lethal-flight", LashOut = "lash-out",
});

words!(PushTier { Open = "open", Chain = "chain", Crowd = "crowd" });

wire_words!(InjuryResult, CasualtyCause, PushTier);

record!(BlockRollData {
    shown_again: Option<bool> = "shownAgain" as maybe, attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId",
    num_dice: i32 = "numDice", is_attacker_choice: bool = "isAttackerChoice", results: Vec<BlockDie> = "results",
    selected_result: Option<BlockDie> = "selectedResult" as maybe, choice_stage: Option<ChoiceStage> = "choiceStage" as maybe,
    team_reroll_available: Option<bool> = "teamRerollAvailable" as maybe, pro_available: Option<bool> = "proAvailable" as maybe,
    brawler_available: Option<bool> = "brawlerAvailable" as maybe,
    veteran_reroll_available: Option<bool> = "veteranRerollAvailable" as maybe,
});

record!(BlockResultChosen {
    attacker: PlayerId = "attackerId",
    defender: PlayerId = "defenderId"
});

record!(ArmorRolled {
    player: PlayerId = "playerId", roll: i32 = "roll", armor: i32 = "armor", broken: bool = "broken",
    roll_type: String = "rollType", dice_team: Option<TeamId> = "diceTeamId" as maybe,
});

record!(InjuryRolled {
    player: PlayerId = "playerId", result: InjuryResult = "result", roll_type: String = "rollType",
    dice_team: Option<TeamId> = "diceTeamId" as maybe, casualty_roll: Option<bool> = "casualtyRoll" as maybe,
    stunned_to_reserves: Option<bool> = "stunnedToReserves" as maybe, causer: Option<PlayerId> = "causerId" as maybe,
});

record!(PlayerKnockedDown { player: PlayerId = "playerId", spill: Option<bool> = "spill" as maybe });

record!(PlayerCasualtyInflicted {
    causer: Option<PlayerId> = "causerId" as maybe, victim: PlayerId = "victimId", cause: CasualtyCause = "cause",
    spp_eligible: bool = "sppEligible",
});

record!(PlayerKilled { causer: Option<PlayerId> = "causerId" as maybe, victim: PlayerId = "victimId" });

record!(KoRecoveryRolled {
    player: PlayerId = "playerId",
    roll: i32 = "roll",
    recovered: bool = "recovered"
});

record!(CrowdAttacks {
    player: PlayerId = "playerId",
    presentation_id: String = "presentationId",
});

record!(PlayerPushedIntoCrowd {
    into: Square = "into", pushed: Option<PushedBy> = "pushed" as maybe,
    player: PlayerId = "playerId", exit_square: Square = "exitSquare",
    awaits_follow_up: Option<bool> = "awaitsFollowUp" as maybe,
});

record!(PlayerPushedIntoWall {
    player: PlayerId = "playerId",
    square: Square = "square",
    wall: Square = "wall",
    fell: bool = "fell",
});

record!(PlayerFellIntoPit {
    player: PlayerId = "playerId",
    from: Square = "from",
    pit: Square = "pit"
});

record!(PlayerClimbedOutOfPit {
    player: PlayerId = "playerId",
    pit: Square = "pit",
    to: Square = "to"
});

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BlockAnalysis {
    pub dice_count: i32,
    pub is_uphill: bool,
    pub attacker_st: i32,
    pub defender_st: i32,
    pub barricade_cover: bool,
    pub attacker_assists: Vec<PlayerId>,
    pub defender_assists: Vec<PlayerId>,
}

record!(ShownBlockAnalysis {
    dice_count: i32 = "diceCount", is_uphill: bool = "isUphill", attacker_st: i32 = "attackerST",
    defender_st: i32 = "defenderST", barricade_cover: bool = "barricadeCover",
    attacker_assists: Vec<Player> = "attackerAssists", defender_assists: Vec<Player> = "defenderAssists",
});

record!(BlockDialog {
    attacker: PlayerId = "attackerId",
    defender: PlayerId = "defenderId",
    analysis: ShownBlockAnalysis = "analysis",
});

record!(RollBlockDice {
    attacker: PlayerId = "attackerId", defender: PlayerId = "defenderId", num_dice: i32 = "numDice",
    is_attacker_choice: bool = "isAttackerChoice", rush_accepted: Option<bool> = "rushAccepted" as maybe,
});

record!(SelectPushDirection {
    defender: PlayerId = "defenderId", attacker: PlayerId = "attackerId", valid_directions: Vec<Square> = "validDirections",
    can_follow_up: bool = "canFollowUp", result_type: Option<String> = "resultType" as maybe,
    after_push: Option<AfterPush> = "afterPush" as maybe, chooser: Option<TeamId> = "chooserTeamId" as maybe,
    push_tier: Option<PushTier> = "pushTier" as maybe,
});

record!(FollowUpPrompt { attacker: PlayerId = "attackerId", target: Square = "targetSquare", repeat: Option<bool> = "repeat" as maybe });

record!(FollowUpResponse {
    attacker: PlayerId = "attackerId", follow_up: bool = "followUp", target: Option<Square> = "targetSquare" as maybe,
});

record!(ResumeBlitzMove {
    player: PlayerId = "playerId"
});

record!(ResumeBallAndChain {
    player: PlayerId = "playerId"
});

record!(KeepBlockDice {
    attacker: PlayerId = "attackerId"
});

record!(TeamRerollBlock {
    attacker: PlayerId = "attackerId"
});

record!(ProRerollBlockDie {
    attacker: PlayerId = "attackerId",
    die_index: i32 = "dieIndex"
});

record!(BrawlerRerollBlockDie {
    attacker: PlayerId = "attackerId"
});

record!(VeteranRerollBlock {
    attacker: PlayerId = "attackerId"
});

record!(BlockResultSelected {
    index: i32 = "index",
    attacker: PlayerId = "attackerId",
    defender: PlayerId = "defenderId",
    result: BlockDie = "result",
});
