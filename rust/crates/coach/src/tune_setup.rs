use alloc::vec::Vec;
use core::cmp::Ordering;

use domain::{
    commands::{DeploymentRole, FormationPosition},
    setup::slot_fit::{Standing, exposure, standing_worth},
    square::Square,
    state::player::Player,
    validators::setup_validator::{ValidateFrameFormationArgs, validate_frame_formation},
    variants::{Format, Frame},
};

const REACH: i32 = 2;
const LOPSIDED: f64 = 2.5;
const STEP_COST: f64 = 0.1;
const WORTH_MOVING: f64 = 0.05;
const WORTH_SHELTERING: f64 = 0.3;
const SHELTERED_DEPTH: i32 = 2;

#[derive(Clone, Copy)]
pub struct Tuning<'a> {
    pub players: &'a [&'a Player],
    pub frame: Frame,
    pub kicking: bool,
}

struct Shift {
    gain: f64,
    place: usize,
    to: Square,
}

fn square_of(position: &FormationPosition) -> Square {
    Square::of(position.x, position.y)
}

fn lane_sum(frame: Frame, squares: impl Iterator<Item = Square>) -> i32 {
    squares.map(|square| frame.spot_of(square).lane).sum()
}

fn lopsided(lanes: i32, count: usize) -> f64 {
    let count = u32::try_from(count).unwrap_or(1).max(1);
    (f64::from(lanes) / f64::from(count)).abs()
}

fn nearby(from: Square) -> impl Iterator<Item = Square> {
    let steps = (-REACH..=REACH).flat_map(|x| (-REACH..=REACH).map(move |y| (x, y)));
    steps
        .filter(|step| *step != (0, 0))
        .map(move |(x, y)| Square::of(from.column() + x, from.row() + y))
}

fn shelter_depth(player: &Player, tuning: &Tuning) -> i32 {
    if tuning.kicking && exposure(player) > WORTH_SHELTERING {
        SHELTERED_DEPTH
    } else {
        0
    }
}

fn shifts_of(tuning: &Tuning, positions: &[FormationPosition], place: usize) -> Vec<Shift> {
    let Tuning {
        players,
        frame,
        kicking,
    } = *tuning;
    let position = positions
        .get(place)
        .filter(|position| position.role != Some(DeploymentRole::Deep));
    let found = position.and_then(|from| {
        Some((
            from,
            players.iter().find(|player| player.id == from.player)?,
        ))
    });
    let Some((from, player)) = found else {
        return Vec::new();
    };
    let from = square_of(from);
    let lanes = lane_sum(frame, positions.iter().map(square_of));
    let balance = lopsided(lanes, positions.len());
    let standing = Standing {
        player,
        frame,
        kicking,
    };
    let deepest = frame.spot_of(from).back.max(shelter_depth(player, tuning));
    let worth = standing_worth(standing, from);
    let shift = |to: Square| {
        let steps = (to.column() - from.column()).abs() + (to.row() - from.row()).abs();
        let moved = lanes - frame.spot_of(from).lane + frame.spot_of(to).lane;
        let gain = standing_worth(standing, to)
            - worth
            - STEP_COST * f64::from(steps)
            - LOPSIDED * (lopsided(moved, positions.len()) - balance);
        Shift { gain, place, to }
    };
    nearby(from)
        .filter(|to| frame.spot_of(*to).back <= deepest)
        .map(shift)
        .collect()
}

fn shifted(positions: &[FormationPosition], shift: &Shift) -> Vec<FormationPosition> {
    let mut next = positions.to_vec();
    if let Some(moved) = next.get_mut(shift.place) {
        moved.x = shift.to.column();
        moved.y = shift.to.row();
    }
    next
}

fn best_shift(
    format: &Format,
    tuning: &Tuning,
    positions: &[FormationPosition],
) -> Option<Vec<FormationPosition>> {
    let mut shifts: Vec<Shift> = (0..positions.len())
        .flat_map(|place| shifts_of(tuning, positions, place))
        .collect();
    shifts.retain(|shift| shift.gain > WORTH_MOVING);
    shifts.sort_by(|a, b| b.gain.partial_cmp(&a.gain).unwrap_or(Ordering::Equal));
    let is_legal = |next: &Vec<FormationPosition>| {
        let squares: Vec<Square> = next.iter().map(square_of).collect();
        let args = ValidateFrameFormationArgs {
            positions: &squares,
            frame: tuning.frame,
            available_player_count: i32::try_from(tuning.players.len()).unwrap_or(i32::MAX),
            limits: None,
        };
        validate_frame_formation(format, args).valid
    };
    shifts
        .iter()
        .map(|shift| shifted(positions, shift))
        .find(is_legal)
}

#[must_use]
pub fn tune_setup(
    format: &Format,
    start: Vec<FormationPosition>,
    tuning: &Tuning,
) -> Vec<FormationPosition> {
    let mut positions = start;
    for _ in 0..positions.len().saturating_mul(2) {
        let Some(next) = best_shift(format, tuning, &positions) else {
            break;
        };
        positions = next;
    }
    positions
}
