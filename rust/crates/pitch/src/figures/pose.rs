use alloc::{format, string::String};

use super::facing::Facing;
use crate::maths::whole;

domain::words!(Clip {
    Block = "block",
    Cheer = "cheer",
    Fall = "fall",
    Idle = "idle",
    Pass = "pass",
    Run = "run",
    Dodge = "dodge",
    Swing = "swing",
    Spill = "spill",
    Barge = "barge",
    Stagger = "stagger",
    Kick = "kick",
    Loop = "loop",
    Plant = "plant",
});

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pose {
    pub clip: Clip,
    pub facing: Facing,
    pub index: u32,
}

impl Clip {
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
            | Self::Stagger
            | Self::Kick
            | Self::Loop
            | Self::Plant => false,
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
