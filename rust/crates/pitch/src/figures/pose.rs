use alloc::{format, string::String};

use super::facing::Facing;
use crate::maths::whole;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Clip {
    Block,
    Cheer,
    Fall,
    Idle,
    Pass,
    Run,
    Dodge,
    Swing,
    Spill,
    Barge,
    Stagger,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pose {
    pub clip: Clip,
    pub facing: Facing,
    pub index: u32,
}

impl Clip {
    pub const ALL: [Self; 11] = [
        Self::Block,
        Self::Cheer,
        Self::Fall,
        Self::Idle,
        Self::Pass,
        Self::Run,
        Self::Dodge,
        Self::Swing,
        Self::Spill,
        Self::Barge,
        Self::Stagger,
    ];

    #[must_use]
    pub const fn word(self) -> &'static str {
        match self {
            Self::Block => "block",
            Self::Cheer => "cheer",
            Self::Fall => "fall",
            Self::Idle => "idle",
            Self::Pass => "pass",
            Self::Run => "run",
            Self::Dodge => "dodge",
            Self::Swing => "swing",
            Self::Spill => "spill",
            Self::Barge => "barge",
            Self::Stagger => "stagger",
        }
    }

    #[must_use]
    pub fn from_word(word: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|clip| clip.word() == word)
    }

    #[must_use]
    pub const fn is_one_shot(self) -> bool {
        match self {
            Self::Fall | Self::Block | Self::Pass => true,
            Self::Cheer
            | Self::Idle
            | Self::Run
            | Self::Dodge
            | Self::Swing
            | Self::Spill
            | Self::Barge
            | Self::Stagger => false,
        }
    }
}

impl Pose {
    #[must_use]
    pub const fn new(clip: Clip, facing: Facing, index: u32) -> Self {
        Self {
            clip,
            facing,
            index,
        }
    }

    #[must_use]
    pub fn name(self) -> String {
        let Self {
            clip,
            facing,
            index,
        } = self;
        format!("{}/{}/{index}", clip.word(), facing.word())
    }
}

#[must_use]
pub fn index_of(value: f64) -> u32 {
    u32::try_from(whole(value)).unwrap_or(0)
}

#[must_use]
pub fn round(value: f64) -> u32 {
    index_of(value + 0.5)
}
