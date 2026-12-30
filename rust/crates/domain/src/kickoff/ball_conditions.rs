use crate::{
    game::Match,
    kickoff::drive_effects::has_drive_condition,
    rules::{
        pass_range::PassType,
        weather::{catch_weather, pick_up_weather, weather_effects},
    },
    square::Square,
    state::words::{DriveCondition, LostBall, WideZone},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RerolledRoll {
    Pickup,
    Block,
    Other,
}

const fn seagull_penalty(pass_type: PassType) -> i32 {
    match pass_type {
        PassType::QuickPass | PassType::ShortPass => -1,
        PassType::LongPass | PassType::LongBomb => -2,
    }
}

#[must_use]
pub const fn lost_ball_handling(m: &Match) -> i32 {
    match m.lost_ball {
        Some(LostBall::Conch) => -1,
        Some(LostBall::BeachBall) => 1,
        None => 0,
    }
}

#[must_use]
pub fn pick_up_modifier(m: &Match) -> i32 {
    let sludge = i32::from(has_drive_condition(m, DriveCondition::StickySludge));
    pick_up_weather(m.weather) + lost_ball_handling(m) + sludge
}

#[must_use]
pub const fn catch_modifier(m: &Match) -> i32 {
    catch_weather(m.weather).saturating_add(lost_ball_handling(m))
}

#[must_use]
pub fn pass_modifier(m: &Match, pass_type: PassType) -> i32 {
    let has_seagulls = has_drive_condition(m, DriveCondition::Seagulls);
    let seagulls = if has_seagulls {
        seagull_penalty(pass_type)
    } else {
        0
    };
    let beach_ball = i32::from(m.lost_ball == Some(LostBall::BeachBall));
    weather_effects(m.weather).passing_ability + seagulls - beach_ball
}

#[must_use]
pub fn carrier_may_pass(m: &Match) -> bool {
    !has_drive_condition(m, DriveCondition::StickySludge)
}

#[must_use]
pub fn team_reroll_barred(m: &Match, roll: RerolledRoll) -> bool {
    roll != RerolledRoll::Other && has_drive_condition(m, DriveCondition::LooseDogs)
}

#[must_use]
pub fn named_wide_zone(format: &Format, square: Square) -> Option<WideZone> {
    let zone = format.layout.frames.first()?.wide_zone_of(square)?;
    WideZone::ALL.get(zone).copied()
}

#[must_use]
pub fn kick_lands_as_touchback(m: &Match, landing: Square) -> bool {
    let flooded = m.drive_effects.as_ref().and_then(|effects| effects.flooded);
    weather_effects(m.weather).is_kickoff_touchback
        || (flooded.is_some() && named_wide_zone(&m.format, landing) == flooded)
}
