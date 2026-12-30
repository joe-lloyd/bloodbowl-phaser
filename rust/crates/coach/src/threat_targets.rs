use domain::{
    skill::Skill,
    state::{player::Player, words::Stat},
};

use crate::{
    board::{BallView, Board, FieldPlayer, carrier_of, distance},
    chance::{d6, with_reroll},
    weights::Weights,
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Removal {
    pub scorer: f64,
    pub stopper: f64,
}

const SQUARES_FOR_FULL_PACE: f64 = 10.0;
const THROW_NEEDS_A_RECEIVER: f64 = 0.5;
const STRENGTH_FOR_A_SURE_HIT: f64 = 4.0;
const TACKLER_BONUS: f64 = 0.25;
const UNRELIABLE: [(Skill, f64); 4] = [
    (Skill::ReallyStupid, 1.0 / 2.0),
    (Skill::UnchannelledFury, 1.0 / 2.0),
    (Skill::AnimalSavagery, 1.0 / 2.0),
    (Skill::BoneHead, 5.0 / 6.0),
];
const HANDS: [Skill; 2] = [Skill::ExtraArms, Skill::BigHand];
const SAFE_HANDS: [Skill; 2] = [Skill::SureHands, Skill::Catch];
const TACKLERS: [Skill; 3] = [Skill::Tackle, Skill::StripBall, Skill::DivingTackle];

fn count(player: &Player, skills: &[Skill]) -> i32 {
    skills
        .iter()
        .map(|skill| i32::from(player.has(*skill)))
        .sum()
}

fn rerolled_with(chance: f64, player: &Player, skill: Skill) -> f64 {
    if player.has(skill) {
        with_reroll(chance)
    } else {
        chance
    }
}

fn reach(player: &Player) -> f64 {
    let sprint = if player.has(Skill::Sprint) { 1.0 } else { 0.0 };
    let sure_feet = if player.has(Skill::SureFeet) {
        0.5
    } else {
        0.0
    };
    f64::from(player.stats.ma) + 2.0 + sprint + sure_feet
}

#[must_use]
pub fn pace(player: &Player) -> f64 {
    (reach(player) / SQUARES_FOR_FULL_PACE).min(1.0)
}

fn hands(player: &Player) -> f64 {
    let pickup = d6(player.stats.get(Stat::Ag) - count(player, &HANDS));
    if count(player, &SAFE_HANDS) > 0 {
        with_reroll(pickup)
    } else {
        pickup
    }
}

fn evasion(player: &Player) -> f64 {
    let marked = i32::from(!player.has(Skill::Stunty));
    let titchy = i32::from(player.has(Skill::Titchy));
    let dodge = d6(player.stats.get(Stat::Ag) + marked - titchy);
    f64::midpoint(1.0, rerolled_with(dodge, player, Skill::Dodge))
}

fn passing(player: &Player) -> f64 {
    if player.stats.pa <= 0 {
        return 0.0;
    }
    let pass = rerolled_with(d6(player.stats.get(Stat::Pa)), player, Skill::Pass);
    THROW_NEEDS_A_RECEIVER * hands(player) * pass
}

#[must_use]
pub fn reliability(player: &Player) -> f64 {
    let held = UNRELIABLE.iter().filter(|(skill, _)| player.has(*skill));
    held.fold(1.0, |left, (_, share)| left * share)
}

fn is_near_loose_ball(board: &Board, player: &FieldPlayer) -> bool {
    let is_near = |at| f64::from(distance(at, player.at)) <= reach(player);
    board
        .balls
        .iter()
        .filter_map(BallView::loose_at)
        .any(is_near)
}

#[must_use]
pub fn handler_rating(player: &Player) -> f64 {
    if player.has(Skill::NoBall) {
        return 0.0;
    }
    let running = hands(player) * pace(player) * evasion(player);
    let either = 1.0 - (1.0 - running) * (1.0 - passing(player));
    reliability(player) * either
}

fn handler(board: &Board, w: &Weights, player: &FieldPlayer) -> f64 {
    let ball = if is_near_loose_ball(board, player) {
        1.0 + w.scorer_near_ball
    } else {
        1.0
    };
    (handler_rating(player) * ball).min(1.0)
}

#[must_use]
pub fn stopper_rating(player: &Player) -> f64 {
    let bonus = if count(player, &TACKLERS) > 0 {
        TACKLER_BONUS
    } else {
        0.0
    };
    let hit = f64::from(player.stats.st) / STRENGTH_FOR_A_SURE_HIT + bonus;
    reliability(player) * pace(player) * hit.min(1.0)
}

fn last_one_share<'p, P: 'p>(
    own: f64,
    others: impl Iterator<Item = &'p P>,
    quality: impl Fn(&P) -> f64,
) -> f64 {
    others.fold(own, |share, mate| share * (1.0 - quality(mate)))
}

#[must_use]
pub fn team_share<'p>(
    others: impl Iterator<Item = &'p Player> + Clone,
    target: &Player,
) -> Removal {
    let others = others.filter(|mate| mate.id != target.id);
    Removal {
        scorer: last_one_share(handler_rating(target), others.clone(), handler_rating),
        stopper: last_one_share(stopper_rating(target), others, stopper_rating),
    }
}

#[must_use]
pub fn removal_of(board: &Board, w: &Weights, target: &FieldPlayer) -> Removal {
    let mates = || {
        board
            .theirs()
            .iter()
            .filter(|mate| mate.team == target.team && mate.id != target.id)
    };
    let do_we_hold_the_ball = carrier_of(board).is_some_and(|carrier| carrier.team == board.us);
    let stopper = || {
        last_one_share(stopper_rating(target), mates(), |mate: &FieldPlayer| {
            stopper_rating(mate)
        })
    };
    Removal {
        scorer: last_one_share(handler(board, w, target), mates(), |mate| {
            handler(board, w, mate)
        }),
        stopper: if do_we_hold_the_ball { stopper() } else { 0.0 },
    }
}
