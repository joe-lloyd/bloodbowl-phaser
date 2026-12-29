use alloc::vec::Vec;

use crate::{
    events::{BlockAnalysis, BlockRollData},
    ids::PlayerId,
    square::Square,
    state::{player::Player, turn::BallId, words::BlockFace},
    table::Table,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PushLink {
    pub player: PlayerId,
    pub from: Square,
    pub to: Option<Square>,
    pub pit: Option<Square>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
#[expect(clippy::struct_excessive_bools, reason = "each skill sets its own fact about the push")]
pub struct PushChain {
    pub attacker: PlayerId,
    pub result: BlockFace,
    pub knock_down_defender: bool,
    pub prevent_follow_up: bool,
    pub strip_ball: bool,
    pub eye_gouge: bool,
    pub grab_push: bool,
    pub side_step_push: bool,
    pub blocker_ignores_reactions: bool,
    pub force_follow_up: bool,
    pub frenzy: bool,
    pub links: Vec<PushLink>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChainLanding {
    pub pushed_by: PlayerId,
    pub fell_through: Vec<PlayerId>,
    pub landed_on_loose_ball: Vec<PlayerId>,
    pub stray_ball: Option<BallId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[expect(clippy::struct_excessive_bools, reason = "each one is a separate fact of the landing")]
pub struct LandedPush {
    pub player: PlayerId,
    pub to: Square,
    pub carried_ball: bool,
    pub on_loose_ball: bool,
    pub falls: bool,
    pub resting: Option<BallId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CrowdExit {
    pub player: PlayerId,
    pub exit_square: Square,
    pub ball: Option<BallId>,
    pub is_turnover: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HeldStep {
    Bounce { at: Square, ball: Option<BallId> },
    Crowd(CrowdExit),
    Land(LandedPush),
    PitTurnover,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PushedTarget {
    pub player: PlayerId,
    pub to: Square,
    pub knock_down: bool,
    pub strip_ball: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HeldPush {
    pub steps: Vec<HeldStep>,
    pub landing: ChainLanding,
    pub target: Option<PushedTarget>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct MultipleBlockState {
    pub attacker: PlayerId,
    pub defenders: [PlayerId; 2],
    pub next_index: usize,
    pub original_strength: i8,
    pub continuation_queued: bool,
    pub analyses: Table<PlayerId, BlockAnalysis>,
    pub board: Vec<Player>,
    pub pile_driver_targets: Vec<PlayerId>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct BlockState {
    pub pending_roll: Option<BlockRollData>,
    pub chain: Option<PushChain>,
    pub held_knock_down: Option<HeldPush>,
    pub pile_driver_targets: Table<PlayerId, PlayerId>,
    pub multiple_block: Option<MultipleBlockState>,
    pub frenzy_extra_for: Option<PlayerId>,
}
