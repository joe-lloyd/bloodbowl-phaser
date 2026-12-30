use crate::{
    ids::{PlayerId, TeamId},
    square::Square,
    state::turn::BallId,
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ThrowIn {
    pub ball: BallId,
    pub toward: Option<Square>,
    pub is_kickoff: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DriveEnd {
    Touchdown,
    Halftime,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BlockPair {
    pub attacker: PlayerId,
    pub defender: PlayerId,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct ChainSquare {
    pub fanatic: PlayerId,
    pub rush_failed: bool,
    pub pushed_down: Option<PlayerId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct NextHalf {
    pub kicking_team: TeamId,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rotation {
    Clockwise,
    CounterClockwise,
}
