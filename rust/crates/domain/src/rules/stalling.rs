use alloc::vec::Vec;

use crate::{
    game::Match,
    inducements::match_inducements::prayer_in_play,
    kickoff::drive_effects::effective_ma,
    rules::{pitch_squares::is_standable_square, square_set::SquareSet},
    skill::Skill,
    skills::rules::squig_rage_rule::restrained_by_herder,
    square::Square,
    state::{inducements::Prayer, player::Player, words::Status},
    variants::{Frame, StallingPenalty},
};

const ACTIVATION_ROLLS: [Skill; 6] = [
    Skill::BoneHead,
    Skill::ReallyStupid,
    Skill::AnimalSavagery,
    Skill::UnchannelledFury,
    Skill::TakeRoot,
    Skill::Bloodlust,
];

const BOTTLE_HITS_ON: i32 = 2;

#[derive(Clone, Copy)]
pub struct CanScoreWithoutDiceArgs<'a> {
    pub player: &'a Player,
    pub players: &'a [&'a Player],
    pub frame: Frame,
}

fn can_run_with_ball(m: &Match, player: &Player, players: &[&Player]) -> bool {
    let is_carrying = player.at.is_some() && m.ball_square(0) == player.at;
    if !is_carrying
        || !player.is(Status::Active)
        || ACTIVATION_ROLLS.iter().any(|&skill| player.has(skill))
    {
        return false;
    }
    if !player.has(Skill::SquigRage) {
        return true;
    }
    let mates: Vec<&Player> = players
        .iter()
        .copied()
        .filter(|mate| mate.team == player.team)
        .collect();
    restrained_by_herder(player, &mates)
}

struct Run<'a> {
    m: &'a Match,
    frame: Frame,
    closed: SquareSet,
    marked: SquareSet,
}

impl Run<'_> {
    fn is_open(&self, square: Square) -> bool {
        !self.closed.has(square) && is_standable_square(&self.m.format, square)
    }

    fn does_reach_end_zone(&mut self, start: Square, ma: i32) -> bool {
        let mut frontier = Vec::from([start]);
        for _ in 0..ma {
            let mut next = Vec::new();
            for square in frontier.iter().flat_map(|square| square.around()) {
                if !self.is_open(square) {
                    continue;
                }
                self.closed.insert(square);
                if self.frame.scores_at(square) {
                    return true;
                }
                if !self.marked.has(square) {
                    next.push(square);
                }
            }
            frontier = next;
        }
        false
    }
}

fn trapdoors(m: &Match) -> &'static [Square] {
    if prayer_in_play(m, Prayer::TreacherousTrapdoor) {
        m.format.layout.trapdoors
    } else {
        &[]
    }
}

#[must_use]
pub fn can_score_without_dice(m: &Match, args: CanScoreWithoutDiceArgs) -> bool {
    let CanScoreWithoutDiceArgs {
        player,
        players,
        frame,
    } = args;
    let Some(start) = player.at.filter(|_| can_run_with_ball(m, player, players)) else {
        return false;
    };
    let rivals = players
        .iter()
        .filter(|other| other.team != player.team && other.has_tackle_zone());
    let marked = rivals
        .filter_map(|rival| rival.at)
        .collect::<SquareSet>()
        .beside();
    if marked.has(start) {
        return false;
    }
    let closed = players
        .iter()
        .filter_map(|other| other.at)
        .chain(trapdoors(m).iter().copied())
        .chain([start]);
    let mut run = Run {
        m,
        frame,
        closed: closed.collect(),
        marked,
    };
    run.does_reach_end_zone(start, effective_ma(m, player))
}

#[must_use]
pub const fn stalling_hits_on(penalty: StallingPenalty, turn_number: i32) -> i32 {
    match penalty {
        StallingPenalty::Bottle => BOTTLE_HITS_ON,
        StallingPenalty::Crowd => turn_number,
    }
}
