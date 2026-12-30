use alloc::{sync::Arc, vec::Vec};
use core::borrow::Borrow;

use crate::{
    controllers::ball_movement_controller::{ScatterArgs, scatter},
    events::{Event, Fumbler, PassFumbled},
    game::{Flow, Match},
    ids::PlayerId,
    rolls::{Check, Checked},
    rules::{
        ball_flight::settle_off_obstacle,
        pitch_squares::{is_on_pitch, ruler_crosses_stall},
        roll_targets::{AccuracyRoll, fumbles},
    },
    skill::Skill,
    skills::rerolls::{WithRerollOfferArgs, with_reroll_offer},
    square::Square,
    state::{player::Player, questions::RollKind, words::Stat},
    variants::Format,
    words::words,
};

pub use crate::rules::pass_range::{PassRange, PassType, pass_range, range_value};

const PASS_SCATTERS: usize = 3;
const SET_PIECE_TARGET: i32 = 2;

pub fn settle_landing(m: &mut Match, square: Square) -> Flow<Square> {
    if is_on_pitch(&m.format, square) {
        settle_off_obstacle(m, square)
    } else {
        Ok(square)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MeasureRangeArgs {
    pub from: Square,
    pub to: Square,
    pub hail_mary: bool,
}

#[must_use]
pub fn measure_range(format: &Format, args: MeasureRangeArgs) -> PassRange {
    let MeasureRangeArgs {
        from,
        to,
        hail_mary,
    } = args;
    if hail_mary {
        return pass_range(PassType::LongBomb);
    }
    let range = pass_range(range_value(from, to).unwrap_or(PassType::LongBomb));
    let stall = i32::from(ruler_crosses_stall(format, from, to));
    PassRange {
        modifier: range.modifier - stall,
        ..range
    }
}

words!(ThrowName { Pass = "Pass", ThrowTeamMate = "Throw Team-mate", KickTeamMate = "Kick Team-mate" });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TestAccuracyArgs {
    pub player: PlayerId,
    pub pass_range: PassRange,
    pub marking_opponents: i32,
    pub extra_modifier: i32,
    pub roll_name: ThrowName,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AccuracyTest {
    pub accurate: bool,
    pub fumbled: bool,
}

impl TestAccuracyArgs {
    const fn modifiers(self) -> i32 {
        self.pass_range
            .modifier
            .saturating_sub(self.marking_opponents)
            .saturating_add(self.extra_modifier)
    }

    const fn kind(self) -> AccuracyRoll {
        match self.roll_name {
            ThrowName::Pass => AccuracyRoll::Pass,
            ThrowName::ThrowTeamMate | ThrowName::KickTeamMate => AccuracyRoll::Throw,
        }
    }

    const fn is_fumbled_by(self, roll: i32) -> bool {
        fumbles(roll, self.modifiers(), self.kind())
    }

    fn roll(self, m: &mut Match) -> Flow<Checked> {
        let thrower = m.player(self.player)?;
        let (card, target) = (Arc::clone(&thrower.card), thrower.stats.get(Stat::Pa));
        m.roll_skill_check(Check {
            reason: self.roll_name.word(),
            target,
            modifier: self.modifiers(),
            player: Some(&card.name),
            team: None,
        })
    }
}

pub fn test_accuracy(m: &mut Match, args: TestAccuracyArgs) -> Flow<AccuracyTest> {
    let Checked { success, roll, .. } = args.roll(m)?;
    Ok(AccuracyTest {
        accurate: success,
        fumbled: args.is_fumbled_by(roll),
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AttemptPassArgs {
    pub player: PlayerId,
    pub from: Square,
    pub to: Square,
    pub marking_opponents: i32,
    pub extra_modifier: i32,
    pub hail_mary: bool,
    pub set_piece: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PassResult {
    pub accurate: bool,
    pub fumbled: bool,
    pub roll: i32,
    pub pass_type: PassType,
}

fn roll_set_piece(m: &mut Match, player: PlayerId) -> Flow<Checked> {
    let card = Arc::clone(&m.player(player)?.card);
    m.roll_skill_check(Check {
        reason: "Pass (Set Piece)",
        target: SET_PIECE_TARGET,
        modifier: 0,
        player: Some(&card.name),
        team: None,
    })
}

pub fn attempt_pass(m: &mut Match, args: AttemptPassArgs) -> Flow<PassResult> {
    let AttemptPassArgs {
        player,
        from,
        to,
        marking_opponents,
        extra_modifier,
        hail_mary,
        set_piece,
    } = args;
    let pass_range = measure_range(
        &m.format,
        MeasureRangeArgs {
            from,
            to,
            hail_mary,
        },
    );
    let test = TestAccuracyArgs {
        player,
        pass_range,
        marking_opponents,
        extra_modifier,
        roll_name: ThrowName::Pass,
    };
    let mut roll = |m: &mut Match| {
        if set_piece {
            roll_set_piece(m, player)
        } else {
            test.roll(m)
        }
    };
    let rolled = with_reroll_offer(
        m,
        WithRerollOfferArgs::of(player, RollKind::Pass, &mut roll),
    )?;
    let fumbled = if set_piece {
        rolled.roll == 1
    } else {
        test.is_fumbled_by(rolled.roll)
    };
    if fumbled {
        m.emit(Event::PassFumbled(PassFumbled {
            player: Fumbler::Player(player),
            position: from,
            bounce_position: from,
            presentation_id: None,
        }))?;
    }
    let accurate = rolled.success && !hail_mary;
    Ok(PassResult {
        accurate,
        fumbled,
        roll: rolled.roll,
        pass_type: pass_range.kind,
    })
}

pub fn scatter_pass(m: &mut Match, target: Square) -> Flow<Vec<Square>> {
    let args = ScatterArgs {
        position: target,
        roll_type: "Scatter",
        squares: PASS_SCATTERS,
    };
    let mut path = scatter(m, args)?;
    path.insert(0, target);
    Ok(path)
}

struct Ruler {
    span: (i16, i16),
    offset: (i16, i16),
}

fn product(a: i16, b: i16) -> i64 {
    i64::from(a) * i64::from(b)
}

fn length(value: i16) -> i64 {
    i64::from(value).abs()
}

const fn times_squared(factor: i64, value: i64) -> i64 {
    factor.saturating_mul(value).saturating_mul(value)
}

impl Ruler {
    fn over(from: Square, landing: Square, square: Square) -> Self {
        let span = |start: i8, end: i8| i16::from(end) - i16::from(start);
        let offset = |start, end, at| span(start, at) + span(end, at);
        Self {
            span: (span(from.x, landing.x), span(from.y, landing.y)),
            offset: (
                offset(from.x, landing.x, square.x),
                offset(from.y, landing.y, square.y),
            ),
        }
    }

    fn length_squared(&self) -> i64 {
        let (x, y) = self.span;
        product(x, x) + product(y, y)
    }

    fn corner_reach(&self) -> i64 {
        length(self.span.0) + length(self.span.1)
    }

    fn is_past_the_ends(&self) -> bool {
        let (across, down) = self.offset;
        let along = (product(across, self.span.0) + product(down, self.span.1)).abs();
        let left = self.length_squared() + self.corner_reach() - along;
        left <= 0 || times_squared(2_500, left) < self.length_squared()
    }

    fn is_beside_the_edges(&self) -> bool {
        let (across, down) = self.offset;
        let aside = (product(down, self.span.0) - product(across, self.span.1)).abs();
        let past = aside - self.corner_reach();
        past > 0 && times_squared(10_000, past) > 29_929 * self.length_squared()
    }

    fn is_outside_the_box(&self, offset: i16, (along, across): (i16, i16)) -> bool {
        let past = 100 * length(offset) - 100 * length(along) - 98;
        past > 0 && times_squared(self.length_squared(), past) > 30_625 * product(across, across)
    }

    fn is_clear(&self) -> bool {
        let (x, y) = self.span;
        self.is_past_the_ends()
            || self.is_beside_the_edges()
            || self.is_outside_the_box(self.offset.0, (x, y))
            || self.is_outside_the_box(self.offset.1, (y, x))
    }
}

#[must_use]
pub fn ruler_overlaps(from: Square, landing: Square, square: Square) -> bool {
    if from == landing {
        square == from
    } else {
        !Ruler::over(from, landing, square).is_clear()
    }
}

fn every_square(format: &Format) -> impl Iterator<Item = Square> + use<> {
    let (cols, rows) = (format.layout.cols, format.layout.rows);
    (0..cols).flat_map(move |x| (0..rows).map(move |y| Square::new(x, y)))
}

#[must_use]
pub fn get_interception_squares(format: &Format, from: Square, to: Square) -> Vec<Square> {
    every_square(format)
        .filter(|&square| square != from && square != to && ruler_overlaps(from, to, square))
        .collect()
}

#[must_use]
pub fn get_all_ranges(
    format: &Format,
    from: Square,
    allowed: &[PassType],
) -> Vec<(Square, PassType)> {
    PassType::ALL
        .iter()
        .filter(|kind| allowed.contains(kind))
        .flat_map(|&kind| {
            every_square(format)
                .filter(move |&square| range_value(from, square) == Some(kind))
                .map(move |square| (square, kind))
        })
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InterceptionAttempt {
    pub player: PlayerId,
    pub modifier: i32,
}

#[derive(Clone, Copy)]
pub struct CheckInterceptionsArgs<'a, P = &'a Player> {
    pub from: Square,
    pub target: Square,
    pub opponents: &'a [P],
    pub is_accurate: bool,
}

#[must_use]
pub fn check_interceptions<P: Borrow<Player>>(
    args: &CheckInterceptionsArgs<P>,
) -> Vec<InterceptionAttempt> {
    let &CheckInterceptionsArgs {
        from,
        target,
        opponents,
        is_accurate,
    } = args;
    let modifier = if is_accurate { -3 } else { -2 };
    let is_under = |at: Square| at != from && at != target && ruler_overlaps(from, target, at);
    opponents
        .iter()
        .map(Borrow::borrow)
        .filter(|rival: &&Player| {
            rival.at.is_some_and(is_under) && rival.has_tackle_zone() && !rival.has(Skill::NoBall)
        })
        .map(|rival| InterceptionAttempt {
            player: rival.id,
            modifier,
        })
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AttemptInterceptionArgs {
    pub player: PlayerId,
    pub base_modifier: i32,
    pub marking_opponents: i32,
}

pub fn attempt_interception(m: &mut Match, args: AttemptInterceptionArgs) -> Flow<Checked> {
    let AttemptInterceptionArgs {
        player,
        base_modifier,
        marking_opponents,
    } = args;
    let interceptor = m.player(player)?;
    let card = Arc::clone(&interceptor.card);
    let check = Check {
        reason: "Interception",
        target: interceptor.stats.get(Stat::Ag),
        modifier: base_modifier - marking_opponents,
        player: Some(&card.name),
        team: Some(interceptor.team),
    };
    m.roll_skill_check(check)
}
