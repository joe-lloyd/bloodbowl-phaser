use domain::{
    inducements::souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    rules::roll_preview::{
        DodgeMarks, PickupTargetArgs, dodge_targets_for, pickup_target, rush_roll_modifier,
        secure_ball_target,
    },
    rules::roll_targets::required_roll,
    skill::Skill,
    skills::{
        reroll_arbiter::{once_available, skill_reroll_available},
        rules::dodging::break_tackle_bonus,
    },
    state::{player::Player, words::Stat},
};

use crate::{
    board::{Board, FieldPlayer, loose_ball},
    cells::{Key, key},
    chance::{CERTAIN, MovementCheck, Rerolls, RollKind, d6, rerolls_for},
    jumps::{Jumps, jumps_for},
    zones::{Leaving, Zones},
};

pub const MAX_STEPS: i32 = 16;
const MARK_ROWS: i32 = 9;
const FIRST_DODGE: i32 = 18;
const DODGE_ROWS: usize = 36;
const DIVE: i32 = -2;
const NO_TARGET: i32 = 7;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pickup {
    #[default]
    Plain,
    Securing,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Landing {
    pub kind: RollKind,
    pub target: i32,
    pub chance: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dodging {
    First,
    Again,
}

#[derive(Clone)]
pub struct SquareRules {
    pub ball: Option<Key>,
    pub rush_target: i32,
    pub rush: f64,
    pub landing: Landing,
    pub steady: bool,
    pub jumps: Option<Jumps>,
    pub rerolls: Rerolls,
    strength: i32,
    dodge_targets: [i32; DODGE_ROWS],
    dodge_clears: [f64; DODGE_ROWS],
    dive_clears: [f64; DODGE_ROWS],
}

#[must_use]
pub fn rush_target(board: &Board, player: &Player) -> i32 {
    required_roll(
        board.game.format.rules.rush_target,
        rush_roll_modifier(board.game, player),
    )
}

fn dodge_targets(board: &Board, player: &Player, bonus: i32) -> [i32; DODGE_ROWS] {
    let souvenir = souvenir_modifier(board.game, player.id, SouvenirRoll::Dodge);
    let can_break = once_available(board.game, player.id, Skill::BreakTackle);
    let first_bonus = if can_break {
        break_tackle_bonus(player)
    } else {
        0
    };
    let target_for = dodge_targets_for(player);
    let mut targets = [0; DODGE_ROWS];
    for (row, target) in (0..).zip(&mut targets) {
        let marks = DodgeMarks {
            marking: row % MARK_ROWS,
            tail: (row / MARK_ROWS) % 2 == 1,
        };
        let first = if row >= FIRST_DODGE { first_bonus } else { 0 };
        *target = target_for(marks, first + souvenir + bonus);
    }
    targets
}

fn landing_for(board: &Board, player: &Player, pickup: Pickup) -> Landing {
    let kind = match pickup {
        Pickup::Plain => RollKind::Pickup,
        Pickup::Securing => RollKind::Secure,
    };
    let Some(square) = loose_ball(board) else {
        return Landing {
            kind,
            target: NO_TARGET,
            chance: CERTAIN,
        };
    };
    let args = PickupTargetArgs {
        player,
        square,
        opponents: board.theirs(),
    };
    let target = match pickup {
        Pickup::Plain => pickup_target(board.game, &args),
        Pickup::Securing => secure_ball_target(board.game, &args),
    };
    Landing {
        kind,
        target,
        chance: d6(target),
    }
}

fn saved_feet(clear: f64) -> f64 {
    clear + (1.0 - clear) / 6.0
}

const fn first_row(dodging: Dodging) -> i32 {
    match dodging {
        Dodging::First => FIRST_DODGE,
        Dodging::Again => 0,
    }
}

impl SquareRules {
    #[must_use]
    pub fn of(board: &Board, player: &FieldPlayer, pickup: Pickup) -> Self {
        let rush_target = rush_target(board, player);
        let steady = player.has(Skill::SteadyFooting);
        let dodge_targets = dodge_targets(board, player, 0);
        let dive_clears = if board.zones().has_dives {
            self::dodge_targets(board, player, DIVE).map(d6)
        } else {
            [0.0; DODGE_ROWS]
        };
        Self {
            ball: loose_ball(board).map(key),
            rush_target,
            rush: if steady {
                saved_feet(d6(rush_target))
            } else {
                d6(rush_target)
            },
            landing: landing_for(board, player, pickup),
            steady,
            jumps: jumps_for(board, player),
            rerolls: rerolls_for(player, |skill| {
                skill_reroll_available(board.game, player.id, skill)
            }),
            strength: player.stats.get(Stat::St),
            dodge_targets,
            dodge_clears: dodge_targets.map(d6),
            dive_clears,
        }
    }

    #[must_use]
    pub fn without_jumps(&self) -> Self {
        Self {
            jumps: None,
            ..self.clone()
        }
    }

    #[must_use]
    pub fn kept_feet(&self, clear: f64) -> f64 {
        if self.steady {
            saved_feet(clear)
        } else {
            clear
        }
    }

    #[must_use]
    pub fn kept_feet_jumping(&self, clear: f64) -> f64 {
        if self.steady {
            clear + (1.0 - clear - 1.0 / 6.0) / 6.0
        } else {
            clear
        }
    }

    #[must_use]
    pub fn row_from(zones: &Zones, from: Key, dodging: Dodging) -> i32 {
        first_row(dodging) + if zones.tails.has(from) { MARK_ROWS } else { 0 }
    }

    #[must_use]
    pub fn clears_from(&self, zones: &Zones, from: Key) -> &[f64; DODGE_ROWS] {
        if zones.dives.has(from) {
            &self.dive_clears
        } else {
            &self.dodge_clears
        }
    }

    #[must_use]
    pub fn dodge_target(&self, row: i32) -> i32 {
        let target = usize::try_from(row)
            .ok()
            .and_then(|row| self.dodge_targets.get(row));
        target.copied().unwrap_or(NO_TARGET)
    }

    #[must_use]
    pub fn grip(&self, zones: &Zones, from: Key, leaving: Leaving) -> f64 {
        zones.grip(from, self.strength, leaving)
    }

    #[must_use]
    pub fn check_in_place(&self, clear: f64) -> Option<MovementCheck> {
        self.steady.then_some(MovementCheck {
            grip: 0.0,
            clear,
            steady: true,
        })
    }

    #[must_use]
    pub fn check_leaving(
        &self,
        zones: &Zones,
        (from, leaving): (Key, Leaving),
        clear: f64,
    ) -> Option<MovementCheck> {
        let grip = self.grip(zones, from, leaving);
        let steady = self.steady;
        (steady || grip > 0.0 || zones.dives.has(from)).then_some(MovementCheck {
            grip,
            clear,
            steady,
        })
    }
}

#[must_use]
pub fn clear_at(clears: &[f64; DODGE_ROWS], row: i32) -> f64 {
    usize::try_from(row)
        .ok()
        .and_then(|row| clears.get(row))
        .copied()
        .unwrap_or(0.0)
}
