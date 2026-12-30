use alloc::vec::Vec;

use domain::{commands::Command, square::Square};

use crate::{
    activation::Role,
    block_activations::{BlockFromArgs, block_from, hit_value, target_value},
    board::{FieldPlayer, distance, neighbours, standing},
    candidates::Candidate,
    kickoff_ground::{KickoffGround, team_squares, under_square},
};

const FIRST_BLOCK: f64 = 0.5;
const CLOSING: f64 = 0.5;
const CLOSE_ENOUGH: i32 = 2;
const WORTHWHILE: f64 = 0.1;

#[derive(Clone)]
pub struct KickoffStep {
    pub player: FieldPlayer,
    pub at: Square,
    pub value: f64,
    pub what: &'static str,
}

struct Worth {
    value: f64,
    what: &'static str,
}

fn first_block(ground: &KickoffGround, player: &FieldPlayer, at: Square) -> f64 {
    let c = &ground.c;
    let near = c
        .board
        .theirs()
        .iter()
        .filter(|rival| standing(rival) && rival.at.is_beside(at));
    near.fold(0.0, |best, target| {
        let odds = block_from(
            c,
            &BlockFromArgs {
                attacker: player,
                target,
                from: at,
                helper: None,
                is_blitz: false,
            },
        );
        let hit = hit_value(c, &odds, target_value(c, player, target))
            - odds.attacker_down * (c.turnover + c.w.own_down);
        hit.max(best)
    })
}

fn contact_cost(ground: &KickoffGround, at: Square) -> f64 {
    f64::from(ground.c.board.marks_at(at)) * ground.c.w.end_in_contact
}

fn receiver_worth(ground: &KickoffGround, player: &FieldPlayer, at: Square) -> Worth {
    let landing = ground.landing;
    if let Some(under) = under_square(ground, player).filter(|under| under.at == at) {
        return Worth {
            value: under.value,
            what: "gets under the ball",
        };
    }
    let block = FIRST_BLOCK * first_block(ground, player, at);
    let contact = contact_cost(ground, at);
    if block > contact {
        return Worth {
            value: block,
            what: "steps up to block",
        };
    }
    let is_corner = landing
        .is_some_and(|landing| landing.x.abs_diff(at.x) == 1 && landing.y.abs_diff(at.y) == 1);
    let corner = if is_corner {
        ground.c.w.cage_corner
    } else {
        0.0
    };
    let away = landing
        .map_or(0, |landing| distance(at, landing))
        .max(CLOSE_ENOUGH);
    Worth {
        value: corner - CLOSING * f64::from(away) - contact,
        what: "drops towards the ball",
    }
}

fn kicker_worth(ground: &KickoffGround, player: &FieldPlayer, at: Square) -> Worth {
    let squares = team_squares(ground);
    let here = squares
        .iter()
        .copied()
        .chain(under_square(ground, player))
        .filter(|square| square.at == at);
    let best = here.reduce(|best, square| {
        if best.value >= square.value {
            best
        } else {
            square
        }
    });
    let is_marking = best.is_some_and(|best| best.role == Role::Mark);
    let across = |landing: Square| (CLOSING / 2.0) * f64::from((at.row() - landing.row()).abs());
    let lane = ground.landing.map_or(0.0, across);
    let contact = if is_marking {
        0.0
    } else {
        contact_cost(ground, at)
    };
    Worth {
        value: best.map_or(0.0, |best| best.value) - lane - contact,
        what: if is_marking {
            "marks a likely receiver"
        } else {
            "closes the lane to the ball"
        },
    }
}

#[must_use]
pub fn kickoff_steps(ground: &KickoffGround, player: &FieldPlayer) -> Vec<KickoffStep> {
    if ground.landing == Some(player.at) {
        return Vec::new();
    }
    let worth = if ground.kicking {
        kicker_worth
    } else {
        receiver_worth
    };
    let here = worth(ground, player, player.at).value;
    let step = |at: Square| {
        let Worth { value, what } = worth(ground, player, at);
        KickoffStep {
            player: player.clone(),
            at,
            value: value - here,
            what,
        }
    };
    free_neighbours(ground, player).map(step).collect()
}

#[must_use]
pub fn best_kickoff_step(
    steps: &[KickoffStep],
    is_open: impl Fn(Square) -> bool,
) -> Option<&KickoffStep> {
    let mut best: Option<&KickoffStep> = None;
    for step in steps.iter().filter(|step| is_open(step.at)) {
        if step.value > best.map_or(WORTHWHILE, |best| best.value) {
            best = Some(step);
        }
    }
    best
}

fn free_neighbours(ground: &KickoffGround, player: &FieldPlayer) -> impl Iterator<Item = Square> {
    let board = &ground.c.board;
    neighbours(&board.game.format, player.at).filter(|square| board.occupant(*square).is_none())
}

#[must_use]
pub fn step_index(candidates: &[Candidate], step: &KickoffStep) -> Option<usize> {
    candidates.iter().position(|candidate| {
        let Command::KickoffMovePlayer(moved) = &candidate.command else {
            return false;
        };
        moved.player == step.player.id && Square::of(moved.x, moved.y) == step.at
    })
}
