use core::borrow::Borrow;

use crate::{
    game::Match,
    inducements::{
        match_inducements::rush_modifier,
        souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    },
    kickoff::ball_conditions::{
        catch_modifier, lost_ball_handling, pass_modifier, pick_up_modifier,
    },
    rules::{
        marking::count_marking,
        pass_range::{PassRange, PassType},
        roll_targets::required_roll,
        weather::weather_effects,
    },
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::{
        player::Player,
        words::{Stat, Weather},
    },
};

pub use crate::rules::marking::marking_players;

const PRESENCE_REACH: i32 = 3;

fn bonus(player: &Player, skill: Skill) -> i32 {
    i32::from(player.has(skill))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DodgeMarks {
    pub marking: i32,
    pub tail: bool,
}

pub fn dodge_targets_for(player: &Player) -> impl Fn(DodgeMarks, i32) -> i32 + use<> {
    let agility = player.stats.get(Stat::Ag);
    let is_stunty = player.has(Skill::Stunty);
    let knack = bonus(player, Skill::Titchy) + bonus(player, Skill::TwoHeads);
    move |DodgeMarks { marking, tail }, extra| {
        let marks = if is_stunty { 0 } else { marking };
        required_roll(agility, extra - marks - i32::from(tail) + knack)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct JumpMarks {
    pub leaving: i32,
    pub landing: i32,
    pub tail: bool,
}

fn jump_penalty(player: &Player, marks: JumpMarks) -> i32 {
    if player.has(Skill::Pogo) {
        return 0;
    }
    let penalty = marks.leaving.max(marks.landing) + i32::from(marks.tail);
    if player.has(Skill::Leap) && penalty > 1 {
        penalty - 1
    } else {
        penalty
    }
}

#[must_use]
pub fn jump_target_for(player: &Player, marks: JumpMarks, extra: i32) -> i32 {
    let legs = bonus(player, Skill::VeryLongLegs);
    required_roll(
        player.stats.get(Stat::Ag),
        legs + extra - jump_penalty(player, marks),
    )
}

fn disturbing<P: Borrow<Player>>(player: &Player, opponents: &[P]) -> i32 {
    let Some(here) = player.at else {
        return 0;
    };
    let is_near = |other: &Player| {
        other
            .at
            .is_some_and(|at| at.distance(here) <= PRESENCE_REACH)
    };
    opponents
        .iter()
        .map(Borrow::borrow)
        .map(|other: &Player| i32::from(other.has(Skill::DisturbingPresence) && is_near(other)))
        .sum()
}

#[derive(Clone, Copy)]
pub struct PickupTargetArgs<'a, P = &'a Player> {
    pub player: &'a Player,
    pub square: Square,
    pub opponents: &'a [P],
}

pub type SecureBallTargetArgs<'a, P = &'a Player> = PickupTargetArgs<'a, P>;

fn handling<P: Borrow<Player>>(m: &Match, args: &PickupTargetArgs<P>) -> i32 {
    let &PickupTargetArgs {
        player,
        square,
        opponents,
    } = args;
    let conditions = pick_up_modifier(m);
    let ground = if player.has(Skill::BigHand) {
        conditions.max(0)
    } else {
        conditions - count_marking(square, opponents)
    };
    ground + souvenir_modifier(m, player.id, SouvenirRoll::PickUp)
}

#[must_use]
pub fn pickup_target<P: Borrow<Player>>(m: &Match, args: &PickupTargetArgs<P>) -> i32 {
    let arms = bonus(args.player, Skill::ExtraArms);
    required_roll(args.player.stats.get(Stat::Ag), handling(m, args) + arms)
}

#[must_use]
pub fn secure_ball_target<P: Borrow<Player>>(m: &Match, args: &SecureBallTargetArgs<P>) -> i32 {
    required_roll(2, handling(m, args))
}

#[must_use]
pub fn rush_roll_modifier(m: &Match, player: &Player) -> i32 {
    rush_modifier(m, player) - bonus(player, Skill::Drunkard)
}

#[must_use]
pub fn throw_conditions(m: &Match, thrower: &Player, pass_type: PassType) -> i32 {
    pass_modifier(m, pass_type) + souvenir_modifier(m, thrower.id, SouvenirRoll::Pass)
}

#[derive(Clone, Copy)]
pub struct CatchTargetArgs<'a, P = &'a Player> {
    pub player: &'a Player,
    pub opponents: &'a [P],
    pub origin: CatchOrigin,
}

fn nervous_marks<P: Borrow<Player>>(player: &Player, opponents: &[P]) -> i32 {
    if player.has(Skill::NervesOfSteel) {
        0
    } else {
        count_marking(player.at, opponents)
    }
}

#[must_use]
pub fn catch_target<P: Borrow<Player>>(m: &Match, args: &CatchTargetArgs<P>) -> i32 {
    let &CatchTargetArgs {
        player,
        opponents,
        origin,
    } = args;
    let dive = if origin == CatchOrigin::Pass {
        bonus(player, Skill::DivingCatch)
    } else {
        0
    };
    let modifier = catch_modifier(m) + souvenir_modifier(m, player.id, SouvenirRoll::Catch)
        - nervous_marks(player, opponents)
        - disturbing(player, opponents)
        + bonus(player, Skill::ExtraArms)
        + dive;
    required_roll(player.stats.get(Stat::Ag), modifier)
}

#[derive(Clone, Copy)]
pub struct PassThrow<'a, P = &'a Player> {
    pub player: &'a Player,
    pub opponents: &'a [P],
    pub conditions: i32,
    pub range: PassRange,
}

#[must_use]
pub fn pass_accuracy_modifier<P: Borrow<Player>>(throw: &PassThrow<P>) -> i32 {
    let &PassThrow {
        player,
        opponents,
        conditions,
        range,
    } = throw;
    let arm = match range.kind {
        PassType::QuickPass | PassType::ShortPass => Skill::Accurate,
        PassType::LongPass | PassType::LongBomb => Skill::Cannoneer,
    };
    range.modifier - nervous_marks(player, opponents) + conditions + bonus(player, arm)
        - disturbing(player, opponents)
}

#[derive(Clone, Copy)]
pub struct InterceptModifiersArgs<'a, P = &'a Player> {
    pub interceptor: &'a Player,
    pub corridor_modifier: i32,
    pub passing_team: &'a [P],
    pub weather: Weather,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InterceptModifiers {
    pub base: i32,
    pub marking: i32,
    pub total: i32,
}

#[must_use]
pub fn intercept_modifiers<P: Borrow<Player>>(
    args: &InterceptModifiersArgs<P>,
) -> InterceptModifiers {
    let &InterceptModifiersArgs {
        interceptor,
        corridor_modifier,
        passing_team,
        weather,
    } = args;
    let marking = count_marking(interceptor.at, passing_team);
    let base = corridor_modifier
        + 2 * bonus(interceptor, Skill::VeryLongLegs)
        + bonus(interceptor, Skill::ExtraArms)
        + weather_effects(weather).ball_handling;
    InterceptModifiers {
        base,
        marking,
        total: base - marking,
    }
}

#[derive(Clone, Copy)]
pub struct InterceptTargetArgs<'a, P = &'a Player> {
    pub interceptor: &'a Player,
    pub corridor_modifier: i32,
    pub passing_team: &'a [P],
}

#[must_use]
pub fn intercept_target<P: Borrow<Player>>(m: &Match, args: &InterceptTargetArgs<P>) -> i32 {
    let &InterceptTargetArgs {
        interceptor,
        corridor_modifier,
        passing_team,
    } = args;
    let modifiers = InterceptModifiersArgs {
        interceptor,
        corridor_modifier,
        passing_team,
        weather: m.weather,
    };
    let modifier = intercept_modifiers(&modifiers).total
        + lost_ball_handling(m)
        + souvenir_modifier(m, interceptor.id, SouvenirRoll::Intercept);
    intercept_need(interceptor, modifier)
}

#[must_use]
pub fn intercept_need(interceptor: &Player, modifier: i32) -> i32 {
    required_roll(interceptor.stats.get(Stat::Ag), modifier)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InterceptLine {
    pub accurate: i32,
    pub inaccurate: i32,
}

#[must_use]
pub fn bomb_intercept_preview_line<P: Borrow<Player>>(
    interceptor: &Player,
    throwing_team: &[P],
) -> InterceptLine {
    let marking = count_marking(interceptor.at, throwing_team);
    InterceptLine {
        accurate: intercept_need(interceptor, -3 - marking),
        inaccurate: intercept_need(interceptor, -2 - marking),
    }
}
