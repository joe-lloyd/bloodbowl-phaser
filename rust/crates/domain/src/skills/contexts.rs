use alloc::{string::String, vec::Vec};

use crate::{
    events::{CasualtyCause, InjuryResult, SkillTriggered},
    ids::{PlayerId, TeamId},
    rules::injury_tables::InjuryTableKind,
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        questions::{AssistAction, BlockDie},
        words::{Action, BlockFace},
    },
};

#[derive(Clone, Debug, PartialEq)]
pub struct DodgeDeclaredContext {
    pub player: PlayerId,
    pub from: Square,
    pub to: Square,
    pub modifiers: i32,
    pub marking_penalty: i32,
    pub skill_reroll_allowed: bool,
    pub escape_cancelled: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct DodgeResolvedContext {
    pub player: PlayerId,
    pub from: Square,
    pub to: Square,
    pub natural_roll: i32,
    pub target: i32,
    pub modifiers: i32,
    pub success: bool,
    pub prone_in_vacated: Option<PlayerId>,
    pub follow_into: Option<PlayerId>,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
#[expect(clippy::struct_excessive_bools, reason = "each hook may change each fact alone")]
pub struct BlockDeclaredContext {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub dice_count: i32,
    pub is_attacker_choice: bool,
    pub attacker_strength: i32,
    pub defender_strength: i32,
    pub is_blitz: bool,
    pub is_ball_and_chain: bool,
    pub cancelled: bool,
    pub relocate_defender_to: Option<Square>,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct DiceReroll {
    pub skill: String,
    pub before: Vec<BlockFace>,
    pub after: Vec<BlockFace>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct BlockDiceRolledContext {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub results: Vec<BlockDie>,
    pub is_attacker_choice: bool,
    pub rerolls: Vec<DiceReroll>,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
#[expect(clippy::struct_excessive_bools, reason = "each hook may change each fact alone")]
pub struct PushContext {
    pub attacker: PlayerId,
    pub pushed: PlayerId,
    pub result: BlockFace,
    pub is_blitz: bool,
    pub pushed_has_ball: bool,
    pub knock_down_defender: bool,
    pub blocker_ignores_reactions: bool,
    pub chain_push: bool,
    pub refused: bool,
    pub prevent_follow_up: bool,
    pub strip_ball: bool,
    pub eye_gouge: bool,
    pub grab_push: bool,
    pub side_step_push: bool,
    pub side_step_choice: bool,
    pub force_follow_up: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
#[expect(clippy::struct_excessive_bools, reason = "each hook may change each fact alone")]
pub struct BlockResultContext {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub result: BlockFace,
    pub is_blitz: bool,
    pub attacker_knocked_down: bool,
    pub defender_knocked_down: bool,
    pub placed_prone: bool,
    pub treat_as_push: bool,
    pub suppress_reactions: bool,
    pub saboteur_exploded: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PickupContext {
    pub player: PlayerId,
    pub marking: i32,
    pub weather: i32,
    pub agility_test: bool,
    pub modifiers: i32,
    pub auto_fail: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CatchOrigin {
    Pass,
    Handoff,
    ThrowIn,
    KickOff,
    Bounce,
}

#[derive(Clone, Debug, PartialEq)]
pub struct CatchContext {
    pub player: PlayerId,
    pub marking: i32,
    pub modifiers: i32,
    pub auto_fail: bool,
    pub origin: Option<CatchOrigin>,
    pub is_pass_target: bool,
    pub diving_catch: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
#[expect(clippy::struct_excessive_bools, reason = "each hook may change each fact alone")]
pub struct PassDeclaredContext {
    pub player: PlayerId,
    pub pass_type: String,
    pub hail_mary: bool,
    pub marking: i32,
    pub modifiers: i32,
    pub target_player: Option<PlayerId>,
    pub refused: bool,
    pub suppress_interception: bool,
    pub cloud_burster: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct HandoffDeclaredContext {
    pub player: PlayerId,
    pub target_player: PlayerId,
    pub refused: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PassResultContext {
    pub player: PlayerId,
    pub roll: i32,
    pub fumbled: bool,
    pub accurate: bool,
    pub keep_ball: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct FollowUpContext {
    pub attacker: PlayerId,
    pub target_square: Square,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MightyBlow {
    pub player: PlayerId,
    pub bonus: i32,
}

#[derive(Clone, Debug, PartialEq)]
#[expect(clippy::struct_excessive_bools, reason = "each hook may change each fact alone")]
pub struct ArmourBreakContext {
    pub player: PlayerId,
    pub caused_by: Option<PlayerId>,
    pub cause: Option<CasualtyCause>,
    pub vacated_square: Option<Square>,
    pub knocked_down: bool,
    pub roll: i32,
    pub armour_modifier: i32,
    pub injury_modifier: i32,
    pub forced_break: bool,
    pub mighty_blow: Option<MightyBlow>,
    pub modifiers_locked: bool,
    pub broken: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct InjuryRollContext {
    pub player: PlayerId,
    pub caused_by: Option<PlayerId>,
    pub roll: i32,
    pub modifier: i32,
    pub table: InjuryTableKind,
    pub ko_downgrade: Option<SkillTriggered>,
    pub result: InjuryResult,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct CasualtyContext {
    pub player: PlayerId,
    pub caused_by: Option<PlayerId>,
    pub cause: Option<CasualtyCause>,
    pub regenerated: bool,
    pub regeneration_roll: Option<i32>,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct RushDeclaredContext {
    pub player: PlayerId,
    pub rush: i32,
    pub modifiers: i32,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct JumpDeclaredContext {
    pub player: PlayerId,
    pub from: Square,
    pub to: Square,
    pub over: Square,
    pub negative_modifier: i32,
    pub bonus_modifier: i32,
    pub escape_cancelled: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct StandUpRollContext {
    pub player: PlayerId,
    pub modifiers: i32,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct TurnEndingContext {
    pub ending_team: TeamId,
    pub rolled_for: Vec<PlayerId>,
    pub stand_up: Vec<PlayerId>,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct TeamRerollGateContext {
    pub player: PlayerId,
    pub allowed: bool,
    pub triggers: Vec<SkillTriggered>,
}

pub struct CountAssistContext<'a> {
    pub assister: &'a Player,
    pub opponent: &'a Player,
    pub action: AssistAction,
    pub active_team: Option<TeamId>,
    pub markers: Vec<&'a Player>,
    pub negated: bool,
}

pub struct ActionDeclaredContext<'a> {
    pub player: &'a Player,
    pub action: Action,
    pub has_ball: bool,
    pub refused: bool,
    pub triggers: Vec<SkillTriggered>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GateFailure {
    Distracted,
    EndActivation,
    Rooted,
    LashOut,
    SquigRage,
    Bloodlust,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ActivationGate {
    pub skill: Skill,
    pub target: i32,
    pub modifier: i32,
    pub on_fail: GateFailure,
}

pub struct ActivationDeclaredContext<'a> {
    pub player: &'a Player,
    pub action: Action,
    pub teammates: &'a [&'a Player],
    pub gates: Vec<ActivationGate>,
}
