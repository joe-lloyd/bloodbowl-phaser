use domain::{ids::PlayerId, square::Square, state::words::Action};

use crate::{
    block_strength::{BlockStage, projected_block},
    board::{Board, BoardMove, FieldPlayer, carried_by, project_board, to_goal_of},
    chance::d6,
    route_rules::rush_target,
    routes::{MovesLeft, moves_left},
    weights::Weights,
    wrestle::Matchup,
};

fn is_blitz(board: &Board) -> bool {
    board
        .game
        .active
        .as_ref()
        .is_some_and(|active| active.action == Some(Action::Blitz))
}

fn second_hit_chance(board: &Board, attacker: &FieldPlayer) -> f64 {
    if !is_blitz(board) {
        return 1.0;
    }
    let MovesLeft { normal, rushes } = moves_left(board, attacker, 0);
    if normal > 0 {
        return 1.0;
    }
    if rushes > 0 {
        d6(rush_target(board, attacker))
    } else {
        0.0
    }
}

struct SecondHit<'b> {
    attacker: &'b FieldPlayer,
    defender: &'b FieldPlayer,
    reach: f64,
    gain: f64,
    loss: f64,
    sign: f64,
}

pub struct FrenzyPrice<'b, 'a> {
    board: &'b Board<'a>,
    w: &'b Weights,
    hit: Option<SecondHit<'b>>,
}

#[must_use]
pub fn frenzy_price<'b, 'a>(
    (board, w): (&'b Board<'a>, &'b Weights),
    attacker: PlayerId,
    defender: &'b FieldPlayer,
) -> FrenzyPrice<'b, 'a> {
    let hit = board
        .find(attacker)
        .and_then(|attacker| second_hit((board, w), attacker, defender));
    FrenzyPrice { board, w, hit }
}

fn second_hit<'b>(
    (board, w): (&'b Board, &Weights),
    attacker: &'b FieldPlayer,
    defender: &'b FieldPlayer,
) -> Option<SecondHit<'b>> {
    let is_holding = carried_by(board, attacker.id).is_some();
    if is_holding && to_goal_of(board, defender.at, attacker.team) == 0 {
        return None;
    }
    let is_carrier = carried_by(board, defender.id).is_some();
    Some(SecondHit {
        attacker,
        defender,
        reach: second_hit_chance(board, attacker),
        gain: if is_carrier {
            w.carrier_knockdown
        } else {
            w.knockdown
        },
        loss: w.turnover_base + w.own_down + if is_holding { w.ball_loss } else { 0.0 },
        sign: if attacker.team == board.us { 1.0 } else { -1.0 },
    })
}

impl FrenzyPrice<'_, '_> {
    #[must_use]
    pub fn at(&self, at: Square) -> f64 {
        let Some(hit) = self
            .hit
            .as_ref()
            .filter(|hit| hit.reach > 0.0 && self.board.occupant(at).is_none())
        else {
            return 0.0;
        };
        let follow = hit.defender.at;
        let hits = [
            BoardMove {
                player: hit.attacker,
                at: follow,
            },
            BoardMove {
                player: hit.defender,
                at,
            },
        ];
        let moved = project_board(self.board, &hits);
        let (attacker, defender) = (hit.attacker.moved(follow), hit.defender.moved(at));
        let matchup = Matchup {
            is_blitz: is_blitz(self.board),
            ..Matchup::of(&attacker, &defender)
        };
        let odds = projected_block(&moved, &matchup, BlockStage::Declared);
        let reward = odds.knockdown * hit.gain + odds.strip * self.w.ball_loss;
        hit.sign * hit.reach * (reward - odds.attacker_down * hit.loss)
    }
}
