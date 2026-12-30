use alloc::rc::Rc;

use domain::{
    managers::turn_manager::get_turn_number,
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        words::{Stat, Status},
    },
};

use crate::{
    board::{
        BallView, Board, FieldPlayer, across_gap, ball_focuses, can_carry, distance, first_ball,
        pitch_width, standing, to_goal,
    },
    evaluation_weights::Features,
    exact::pow,
};

const GOAL_SCALE: f64 = 25.0;
const RUSHES: i32 = 2;
const RUSH_CHANCE: f64 = 0.7;
const FAR: i32 = 99;
const NEAR: i32 = 3;
const REACHERS_SCALE: f64 = 4.0;
const CLOSER_CAP: i32 = 6;
const MOST_HANDS: i32 = 3;

fn count<T>(items: impl Iterator<Item = T>, test: impl Fn(&T) -> bool) -> i32 {
    items.filter(|item| test(item)).map(|_| 1).sum()
}

fn turns_after_this(board: &Board) -> i32 {
    (board.game.format.rules.turns_per_half - get_turn_number(board.game, board.us)).max(0)
}

fn die_chance(attacker: &Player, defender: &Player) -> f64 {
    let does_dodge = defender.has(Skill::Dodge) && !attacker.has(Skill::Tackle);
    let does_block = attacker.has(Skill::Block) && !defender.has(Skill::Block);
    1.0 / if does_dodge { 3.0 } else { 2.0 } + if does_block { 1.0 / 6.0 } else { 0.0 }
}

const fn dice_for(stronger: i32, weaker: i32) -> i32 {
    if stronger == weaker {
        return 1;
    }
    if stronger > 2 * weaker { 3 } else { 2 }
}

fn knockdown_chance(die: f64, strength: i32, against: i32) -> f64 {
    if strength > against {
        1.0 - pow(1.0 - die, dice_for(strength, against))
    } else {
        pow(die, dice_for(against, strength))
    }
}

fn arrival_chance(board: &Board, attacker: &FieldPlayer, gap: i32) -> f64 {
    if gap <= 1 {
        return 1.0;
    }
    let steps = gap - 1;
    let ma = attacker.stats.get(Stat::Ma);
    if steps > ma + RUSHES {
        return 0.0;
    }
    let is_marked = board
        .ours()
        .iter()
        .any(|mate| mate.at.is_beside(attacker.at) && mate.has_tackle_zone());
    let leaves = f64::from(7 - attacker.stats.get(Stat::Ag)) / 6.0;
    let leaves = if is_marked {
        leaves.clamp(1.0 / 6.0, 5.0 / 6.0)
    } else {
        1.0
    };
    leaves * if steps <= ma { 1.0 } else { RUSH_CHANCE }
}

fn hits_on<'b>(board: &'b Board, carrier: &'b FieldPlayer) -> impl Iterator<Item = f64> + 'b {
    let attackers = || board.theirs().iter().filter(|rival| standing(rival));
    let beside = count(attackers(), |rival| distance(rival.at, carrier.at) <= 1);
    attackers().map(move |attacker| {
        let gap = distance(attacker.at, carrier.at);
        let strength = attacker.stats.get(Stat::St) + beside - i32::from(gap <= 1);
        let against = carrier.stats.get(Stat::St).max(1);
        knockdown_chance(die_chance(attacker, carrier), strength, against)
            * arrival_chance(board, attacker, gap)
    })
}

fn turns_to_score(carrier: &Player, steps: i32) -> i32 {
    if steps == 0 {
        return 0;
    }
    let ma = carrier.stats.get(Stat::Ma).max(1);
    (steps - RUSHES + ma - 1).div_euclid(ma).max(1)
}

fn we_carry(board: &Board, carrier: &FieldPlayer) -> Features {
    let at = carrier.at;
    let steps = to_goal(board, at);
    let hits = || hits_on(board, carrier).filter(|chance| *chance > 0.0);
    let is_ahead = |rival: &FieldPlayer| {
        to_goal(board, rival.at) < steps
            && across_gap(board, rival.at, at) <= NEAR
            && standing(rival)
    };
    let is_near = |mate: &FieldPlayer| {
        distance(mate.at, at) <= NEAR && mate.id != carrier.id && standing(mate)
    };
    Features {
        ours_hit: hits().fold(0.0, f64::max),
        ours_reachers: f64::from(count(hits(), |_| true)) / REACHERS_SCALE,
        ours_can_make: if turns_to_score(carrier, steps) <= turns_after_this(board) {
            1.0
        } else {
            0.0
        },
        ours_dodge: if carrier.has(Skill::Dodge) { 1.0 } else { 0.0 },
        ours_near: f64::from(count(board.ours().iter(), |mate| is_near(mate))),
        ours_ahead: f64::from(count(board.theirs().iter(), |rival| is_ahead(rival))),
        ..Features::default()
    }
}

fn they_carry(board: &Board, at: Square) -> Features {
    let steps = to_goal(board, at);
    let goalside = count(board.ours().iter(), |mate| {
        standing(mate) && to_goal(board, mate.at) > steps
    });
    Features {
        theirs_goalside: f64::from(goalside),
        ..Features::default()
    }
}

#[derive(Clone, Copy)]
struct Side<'b> {
    players: &'b [FieldPlayer],
    at: Square,
}

impl Side<'_> {
    fn gaps(self) -> impl Iterator<Item = (i32, i32)> {
        let able = self
            .players
            .iter()
            .filter(|player| standing(player) && can_carry(player));
        able.map(move |player| {
            (
                distance(player.at, self.at),
                player.stats.get(Stat::Ma) + RUSHES,
            )
        })
    }

    fn scores(self, left: i32) -> f64 {
        if self.gaps().any(|(gap, reach)| gap + left <= reach) {
            1.0
        } else {
            0.0
        }
    }

    fn nearest(self) -> i32 {
        self.gaps().fold(FAR, |nearest, (gap, _)| nearest.min(gap))
    }
}

fn nobody_carries(board: &Board, at: Square) -> Features {
    let steps = to_goal(board, at);
    let (ours, theirs) = (
        Side {
            players: board.ours(),
            at,
        },
        Side {
            players: board.theirs(),
            at,
        },
    );
    let closer = (theirs.nearest() - ours.nearest()).clamp(-CLOSER_CAP, CLOSER_CAP);
    Features {
        loose_ours: f64::from(count(ours.gaps(), |(gap, _)| *gap <= 1).min(MOST_HANDS)),
        loose_they_score: theirs.scores(pitch_width(&board.game.format) - 1 - steps),
        loose_we_score: if turns_after_this(board) > 0 {
            ours.scores(steps)
        } else {
            0.0
        },
        loose_closer: f64::from(closer) / f64::from(CLOSER_CAP),
        ..Features::default()
    }
}

fn fight_for(board: &Board) -> Features {
    let ball = first_ball(board);
    let Some(at) = ball.at() else {
        return Features::default();
    };
    let fight = match ball {
        BallView::Carried { carrier, .. } if carrier.team == board.us => we_carry(board, carrier),
        BallView::Carried { .. } => they_carry(board, at),
        BallView::Loose { .. } | BallView::None { .. } => nobody_carries(board, at),
    };
    Features {
        ball_to_goal: f64::from(to_goal(board, at)) / GOAL_SCALE,
        ..fight
    }
}

fn joined(known: &Features, more: &Features) -> Features {
    Features {
        ball_to_goal: known.ball_to_goal + more.ball_to_goal,
        ours_hit: known.ours_hit + more.ours_hit,
        ours_reachers: known.ours_reachers + more.ours_reachers,
        ours_can_make: known.ours_can_make + more.ours_can_make,
        ours_dodge: known.ours_dodge + more.ours_dodge,
        ours_near: known.ours_near + more.ours_near,
        ours_ahead: known.ours_ahead + more.ours_ahead,
        theirs_goalside: known.theirs_goalside + more.theirs_goalside,
        loose_ours: known.loose_ours + more.loose_ours,
        loose_they_score: known.loose_they_score + more.loose_they_score,
        loose_we_score: known.loose_we_score + more.loose_we_score,
        loose_closer: known.loose_closer + more.loose_closer,
        ..*known
    }
}

#[must_use]
pub fn ball_fight(board: &Rc<Board>, known: &Features) -> Features {
    let prone = count(board.theirs().iter(), |rival| rival.is(Status::Prone));
    let total = ball_focuses(board)
        .iter()
        .fold(*known, |known, board| joined(&known, &fight_for(board)));
    Features {
        theirs_prone: f64::from(prone),
        ..total
    }
}
