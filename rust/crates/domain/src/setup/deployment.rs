use alloc::{format, string::String, vec, vec::Vec};

use super::slot_fit::{Fitting, Slot, Standing, slot_fit};
use crate::{
    commands::{DeploymentRole, FormationPosition},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    rules::{square_set::SquareSet, team_captain::team_captain},
    square::Square,
    state::player::Player,
    variants::{Frame, Layout, Span},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DeploymentUse {
    Kick,
    Receive,
    Any,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Reach {
    Centre,
    Wide,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DeploymentSlot {
    back: i8,
    lane: i8,
    role: DeploymentRole,
    reach: Reach,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Deployment {
    pub name: &'static str,
    pub usage: DeploymentUse,
    pub slots: [DeploymentSlot; 7],
}

const TOUCHLINE: i8 = 99;
const INNER_WIDE: i8 = 4;

const fn at(back: i8, lane: i8, role: DeploymentRole) -> DeploymentSlot {
    DeploymentSlot {
        back,
        lane,
        role,
        reach: Reach::Centre,
    }
}

const fn wide(back: i8, lane: i8) -> DeploymentSlot {
    DeploymentSlot {
        back,
        lane,
        role: DeploymentRole::Flank,
        reach: Reach::Wide,
    }
}

const fn line(lane: i8) -> DeploymentSlot {
    at(0, lane, DeploymentRole::Line)
}

const fn support(back: i8, lane: i8) -> DeploymentSlot {
    at(back, lane, DeploymentRole::Support)
}

const fn deep(back: i8, lane: i8) -> DeploymentSlot {
    at(back, lane, DeploymentRole::Deep)
}

pub static DEPLOYMENTS: [Deployment; 9] = [
    Deployment {
        name: "Balanced",
        usage: DeploymentUse::Any,
        slots: [
            line(-1),
            line(0),
            line(1),
            support(2, -3),
            support(2, 3),
            deep(4, -1),
            support(4, 1),
        ],
    },
    Deployment {
        name: "Spread",
        usage: DeploymentUse::Any,
        slots: [
            line(-2),
            line(0),
            line(2),
            wide(2, -TOUCHLINE),
            wide(2, TOUCHLINE),
            deep(4, -TOUCHLINE),
            support(4, TOUCHLINE),
        ],
    },
    Deployment {
        name: "Bunker",
        usage: DeploymentUse::Any,
        slots: [
            line(-1),
            line(0),
            line(1),
            support(1, -1),
            support(1, 1),
            support(2, 0),
            deep(4, 0),
        ],
    },
    Deployment {
        name: "Kick: Blitz line",
        usage: DeploymentUse::Kick,
        slots: [
            line(-2),
            line(-1),
            line(0),
            line(1),
            line(2),
            wide(0, -INNER_WIDE),
            wide(0, INNER_WIDE),
        ],
    },
    Deployment {
        name: "Kick: Press",
        usage: DeploymentUse::Kick,
        slots: [
            line(-1),
            line(0),
            line(1),
            wide(0, -INNER_WIDE),
            wide(0, INNER_WIDE),
            support(2, 0),
            deep(4, 0),
        ],
    },
    Deployment {
        name: "Kick: Screen",
        usage: DeploymentUse::Kick,
        slots: [
            line(-1),
            line(0),
            line(1),
            support(2, -3),
            support(2, 3),
            support(3, 0),
            deep(5, 0),
        ],
    },
    Deployment {
        name: "Receive: Wedge",
        usage: DeploymentUse::Receive,
        slots: [
            line(-1),
            line(0),
            line(1),
            support(1, -2),
            support(1, 2),
            deep(2, 0),
            support(3, 0),
        ],
    },
    Deployment {
        name: "Receive: Full line",
        usage: DeploymentUse::Receive,
        slots: [
            line(-2),
            line(-1),
            line(0),
            line(1),
            line(2),
            deep(3, -1),
            support(3, 1),
        ],
    },
    Deployment {
        name: "Receive: Flank",
        usage: DeploymentUse::Receive,
        slots: [
            line(-1),
            line(0),
            line(1),
            wide(1, -INNER_WIDE),
            wide(1, INNER_WIDE),
            deep(3, -1),
            support(3, 1),
        ],
    },
];

const ARENA: Deployment = Deployment {
    name: "Arena",
    usage: DeploymentUse::Any,
    slots: [
        line(-1),
        line(0),
        line(1),
        support(1, 0),
        support(2, -3),
        support(2, 3),
        deep(4, -1),
    ],
};

#[must_use]
pub fn setup_label(name: &str) -> String {
    format!("Set up in the {name} formation")
}

#[derive(Clone, Copy, Debug)]
pub struct SetupArea {
    pub layout: &'static Layout,
    pub frame: Frame,
}

fn ring(centre: Square, reach: i8) -> impl Iterator<Item = Square> {
    let furthest = reach.saturating_neg();
    (furthest..=reach)
        .flat_map(move |x| (furthest..=reach).map(move |y| Square::new(x, y)))
        .filter(move |step| step.x.abs().max(step.y.abs()) == reach)
        .map(move |step| centre.plus(step))
}

fn nearest_free(area: SetupArea, wanted: Square, taken: &SquareSet) -> Square {
    let is_free = |&square: &Square| {
        area.frame.in_setup_section(square) && area.layout.is_playable(square) && !taken.has(square)
    };
    (0..area.layout.cols)
        .flat_map(|reach| ring(wanted, reach))
        .find(is_free)
        .unwrap_or(wanted)
}

#[must_use]
pub fn settle_squares(area: SetupArea, wanted: &[Square]) -> Vec<Square> {
    let mut taken = SquareSet::default();
    let settle = |&square: &Square| {
        let free = nearest_free(area, square, &taken);
        taken.insert(free);
        free
    };
    wanted.iter().map(settle).collect()
}

fn slot_across(frame: Frame, slot: DeploymentSlot) -> i8 {
    let arm = frame.arm;
    let [lower, upper] = arm.wide;
    let span = match slot.reach {
        Reach::Wide if slot.lane == -INNER_WIDE => return lower.max,
        Reach::Wide if slot.lane == INNER_WIDE => return upper.min,
        Reach::Wide => Span::new(0, arm.width.saturating_sub(1)),
        Reach::Centre => arm.centre,
    };
    (arm.width / 2)
        .saturating_add(slot.lane)
        .max(span.min)
        .min(span.max)
}

fn slot_square(frame: Frame, slot: DeploymentSlot) -> Square {
    let scrimmage = frame.arm.scrimmage;
    let along = scrimmage.saturating_sub(slot.back).max(0).min(scrimmage);
    frame.square_at(along, slot_across(frame, slot))
}

#[must_use]
pub fn deployment_squares(area: SetupArea, deployment: &Deployment) -> Vec<Slot> {
    let wanted = deployment.slots.map(|slot| slot_square(area.frame, slot));
    settle_squares(area, &wanted)
        .into_iter()
        .zip(deployment.slots)
        .map(|(square, slot)| Slot {
            square,
            role: Some(slot.role),
        })
        .collect()
}

#[derive(Clone, Copy)]
pub struct Assignment<'a> {
    pub squares: &'a [Slot],
    pub players: &'a [&'a Player],
    pub frame: Frame,
    pub kicking: bool,
    pub must_field: Option<PlayerId>,
}

#[derive(Clone, Copy)]
struct Reached {
    total: f64,
    slot: Option<usize>,
}

const NOT_REACHED: Reached = Reached {
    total: f64::NEG_INFINITY,
    slot: None,
};

struct Turn<'a> {
    fit: &'a [f64],
    is_required: bool,
}

fn with_slot(mask: usize, slot: usize) -> usize {
    let bit = u32::try_from(slot)
        .ok()
        .and_then(|slot| 1_usize.checked_shl(slot));
    mask | bit.unwrap_or(0)
}

fn extend(before: &[Reached], turn: &Turn) -> Vec<Reached> {
    let left_out = |held: &Reached| Reached {
        slot: None,
        ..if turn.is_required { NOT_REACHED } else { *held }
    };
    let mut next: Vec<Reached> = before.iter().map(left_out).collect();
    let bases = before
        .iter()
        .enumerate()
        .filter(|(_, held)| held.total.is_finite());
    for (mask, base) in bases {
        for (slot, gain) in turn.fit.iter().enumerate() {
            let into = with_slot(mask, slot);
            let total = base.total + gain;
            if let Some(held) = next
                .get_mut(into)
                .filter(|held| into != mask && total > held.total)
            {
                *held = Reached {
                    total,
                    slot: Some(slot),
                };
            }
        }
    }
    next
}

fn slots_left(masks: usize, turns: &[Vec<Reached>]) -> Vec<Option<usize>> {
    let mut mask = masks.saturating_sub(1);
    let mut chosen: Vec<Option<usize>> = turns
        .iter()
        .rev()
        .map(|reached| {
            let slot = reached.get(mask).and_then(|held| held.slot);
            mask &= !slot.map_or(0, |slot| with_slot(0, slot));
            slot
        })
        .collect();
    chosen.reverse();
    chosen
}

#[must_use]
pub fn assign_players(assignment: Assignment) -> Vec<FormationPosition> {
    assign_by(assignment, slot_fit)
}

pub(crate) fn assign_by(
    assignment: Assignment,
    fit_of: fn(Fitting) -> f64,
) -> Vec<FormationPosition> {
    let Assignment {
        squares,
        players,
        frame,
        kicking,
        must_field,
    } = assignment;
    let slots = squares
        .get(..squares.len().min(players.len()))
        .unwrap_or_default();
    let masks = with_slot(0, slots.len());
    let mut held = vec![NOT_REACHED; masks];
    if let Some(empty) = held.first_mut() {
        empty.total = 0.0;
    }
    let mut turns = Vec::with_capacity(players.len());
    for &player in players {
        let standing = Standing {
            player,
            frame,
            kicking,
        };
        let fit: Vec<f64> = slots
            .iter()
            .map(|&slot| fit_of(Fitting { standing, slot }))
            .collect();
        held = extend(
            &held,
            &Turn {
                fit: &fit,
                is_required: must_field == Some(player.id),
            },
        );
        turns.push(held.clone());
    }
    let place = |(player, slot): (&&Player, Option<usize>)| {
        let Slot { square, role } = *slots.get(slot?)?;
        Some(FormationPosition {
            player: player.id,
            x: square.column(),
            y: square.row(),
            role,
        })
    };
    players
        .iter()
        .zip(slots_left(masks, &turns))
        .filter_map(place)
        .collect()
}

pub fn seat_formation(
    m: &Match,
    team: TeamId,
    players: &[&Player],
) -> Flow<Vec<FormationPosition>> {
    let frame = m.frame(team)?;
    let must_field = team_captain(m, m.team(team)?).map(|captain| captain.id);
    let squares = deployment_squares(
        SetupArea {
            layout: m.format.layout,
            frame,
        },
        &ARENA,
    );
    Ok(assign_players(Assignment {
        squares: &squares,
        players,
        frame,
        kicking: false,
        must_field,
    }))
}
