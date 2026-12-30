use alloc::vec::Vec;

use domain::{
    ids::TeamId,
    managers::turn_manager::get_turn_number,
    rules::team_value::player_value,
    state::{player::Player, words::Status},
};

use crate::{
    board::{Board, carries_for},
    board_memo::Family,
    exact::exp,
    threat_targets::team_share,
    weights::Weights,
};

#[derive(Clone, Copy)]
pub struct Valuer<'b, 'a> {
    pub board: &'b Board<'a>,
    pub w: &'b Weights,
}

pub const HALF_SAVED: f64 = 1.0 / 2.0;
const DRIVES_PER_HALF: f64 = 2.0;
const LINEMAN_VALUE: f64 = 50_000.0;

fn turns_per_half(board: &Board) -> i32 {
    board.game.format.rules.turns_per_half
}

#[must_use]
pub fn drive_turns(board: &Board) -> f64 {
    f64::from(turns_per_half(board)) / DRIVES_PER_HALF
}

const fn is_playing(status: Status) -> bool {
    match status {
        Status::Active | Status::Prone | Status::Stunned | Status::Reserve => true,
        Status::Ko | Status::Injured | Status::Dead | Status::Removed => false,
    }
}

#[must_use]
pub fn match_turns_left(board: &Board) -> i32 {
    let half = turns_per_half(board);
    let left = (half - get_turn_number(board.game, board.us)).max(0);
    if board.half2 { left } else { left + half }
}

fn squad<'a>(
    board: &Board<'a>,
    team: TeamId,
) -> impl Iterator<Item = &'a Player> + Clone + use<'a> {
    let players: Vec<&'a Player> = board
        .game
        .squad(team)
        .filter(|player| is_playing(player.status))
        .collect();
    players.into_iter()
}

fn squad_size(board: &Board, team: TeamId) -> i32 {
    board
        .game
        .squad(team)
        .map(|player| i32::from(is_playing(player.status)))
        .sum()
}

#[must_use]
pub fn price_scale(w: &Weights, player: &Player) -> f64 {
    w.own_down * (f64::from(player_value(player)) / LINEMAN_VALUE).max(1.0)
}

fn spare_bodies(board: &Board, team: TeamId) -> i32 {
    let teams = [board.us]
        .into_iter()
        .chain(board.rivals.iter().map(|seat| seat.team));
    let own = squad_size(board, team);
    let most = teams
        .filter(|other| *other != team)
        .map(|other| squad_size(board, other))
        .max()
        .unwrap_or(0);
    let short = (own - board.game.format.rules.setup.max_on_pitch).min(0);
    own - most.max(0) + short
}

#[must_use]
pub fn clock_factor(board: &Board, weight: f64) -> f64 {
    let turns = f64::from(2 * turns_per_half(board));
    let share = (f64::from(match_turns_left(board) + 1) / turns).min(1.0);
    1.0 - weight * (1.0 - share)
}

struct LossScales;

impl Family for LossScales {
    type Key = (TeamId, u64, u64);
    type Value = f64;
}

#[must_use]
pub fn loss_scale(Valuer { board, w }: Valuer, team: TeamId) -> f64 {
    let key = (team, w.loss_clock.to_bits(), w.spare_loss.to_bits());
    board.memo.get_or::<LossScales>(key, || {
        clock_factor(board, w.loss_clock)
            * exp(-w.spare_loss * f64::from(spare_bodies(board, team)))
    })
}

#[must_use]
pub fn half_worth(Valuer { board, w }: Valuer, player: &Player) -> f64 {
    let share = team_share(squad(board, player.team), player);
    price_scale(w, player) + w.scorer_out * share.scorer + w.stopper_down * share.stopper
}

#[must_use]
pub fn turns_worth(valuer: Valuer, player: &Player, turns: f64) -> f64 {
    (half_worth(valuer, player) * turns) / f64::from(turns_per_half(valuer.board))
}

#[must_use]
pub fn lasting_worth(Valuer { board, w }: Valuer, player: &Player) -> f64 {
    if carries_for(board, player.team) {
        price_scale(w, player) * (w.season_injury - 1.0)
    } else {
        0.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Use {
    pub worth: f64,
    pub rate: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Hold<'a> {
    pub now: f64,
    pub later: &'a [Use],
    pub turns: f64,
    pub held: i32,
}

#[must_use]
pub fn hold_worth(hold: Hold) -> f64 {
    let Hold {
        now,
        later,
        turns,
        held,
    } = hold;
    let better = || later.iter().filter(|later| later.worth > now);
    let rate = better().fold(0.0, |sum, later| sum + later.rate);
    if rate == 0.0 {
        return 0.0;
    }
    let expected = rate * turns;
    let mut fewer = 0.0;
    let mut term = exp(-expected);
    for count in 1..=held {
        fewer += term;
        term *= expected / f64::from(count);
    }
    let mean = better().fold(0.0, |sum, later| sum + later.rate * later.worth) / rate;
    (1.0 - fewer) * mean
}

#[must_use]
pub fn later_uses(valuer: Valuer, patient: &Player, later: impl FnMut(&Player) -> Use) -> Vec<Use> {
    squad(valuer.board, valuer.board.us)
        .filter(|mate| mate.id != patient.id)
        .map(later)
        .collect()
}
