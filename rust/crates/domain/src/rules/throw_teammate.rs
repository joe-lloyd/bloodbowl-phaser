use crate::{
    commands::SwoopFacing,
    rules::{
        pass_range::{PassType, range_value},
        pitch_squares::obstacle_kind_at,
    },
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        words::{Status, TeamMateMode},
    },
    variants::{Format, ObstacleKind},
};

const STRONGEST_THROWN: i8 = 3;

const MODES: [(TeamMateMode, Skill); 2] = [
    (TeamMateMode::Throw, Skill::ThrowTeamMate),
    (TeamMateMode::Kick, Skill::KickTeamMate),
];

pub fn team_mate_modes(player: &Player) -> impl Iterator<Item = TeamMateMode> {
    let known = MODES.iter().filter(|(_, skill)| player.has(*skill));
    known.map(|(mode, _)| *mode)
}

#[must_use]
pub fn is_right_stuff_eligible(player: &Player) -> bool {
    player.has(Skill::RightStuff) && player.stats.st <= STRONGEST_THROWN
}

const fn can_be_picked_up(status: Status) -> bool {
    match status {
        Status::Active | Status::Prone | Status::Stunned => true,
        Status::Ko | Status::Injured | Status::Dead | Status::Reserve | Status::Removed => false,
    }
}

#[must_use]
pub fn is_throwable_mate(thrower: &Player, mate: &Player) -> bool {
    mate.id != thrower.id
        && mate.team == thrower.team
        && mate.at.is_some()
        && can_be_picked_up(mate.status)
        && is_right_stuff_eligible(mate)
}

#[must_use]
pub fn fails_landing_outright(thrown: &Player) -> bool {
    !thrown.has_tackle_zone()
}

#[must_use]
pub fn is_throw_teammate_in_range(format: &Format, from: Square, to: Square) -> bool {
    obstacle_kind_at(format, to) != Some(ObstacleKind::MarketStall)
        && matches!(
            range_value(from, to),
            Some(PassType::QuickPass | PassType::ShortPass)
        )
}

pub fn short_throw_aims(format: &Format, from: Square) -> impl Iterator<Item = Square> {
    let (cols, rows) = (format.layout.cols, format.layout.rows);
    (0..cols)
        .flat_map(move |x| (0..rows).map(move |y| Square::new(x, y)))
        .filter(move |&aim| is_throw_teammate_in_range(format, from, aim))
}

#[must_use]
pub const fn swoop_facing_index(facing: SwoopFacing) -> usize {
    match facing {
        SwoopFacing::North => 0,
        SwoopFacing::East => 2,
        SwoopFacing::South => 4,
        SwoopFacing::West => 6,
    }
}
