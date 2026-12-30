use alloc::format;

use crate::{
    events::{Event, PhaseChanged, Rolled, WeatherReady},
    game::{Flow, Match},
    ids::TeamId,
    inducements::{master_chef, pregame::assert_pregame_purchases_complete},
    json::Json,
    managers::{
        setup_manager,
        turn_manager::{self, has_game_started},
        weather_manager::roll_weather,
    },
    service::inducements::{ready_inducements, skip_unaffordable_inducements},
    skills::reroll_arbiter,
    state::words::{Phase, SubPhase},
};

const TEAMS_BEFORE_WEATHER: usize = 2;
const COIN_SIDES: u16 = 2;

pub fn ready_for_weather(m: &mut Match, team: TeamId) -> Flow<bool> {
    let is_intro = m.phase == Phase::Setup && m.sub_phase == Some(SubPhase::Intro);
    if !is_intro || m.find_team(team).is_none() || weather_rolled(m) {
        return Ok(false);
    }
    let ready = m.weather_ready.get_or_insert_default();
    if !ready.contains(&team) {
        ready.push(team);
    }
    let teams = ready.clone();
    if m.pregame.is_some() {
        ready_inducements(m, team)?;
    }
    m.emit(Event::WeatherReady(WeatherReady { teams }))?;
    if weather_rolled(m) {
        roll_weather(m)?;
        skip_unaffordable_inducements(m)?;
    }
    Ok(true)
}

#[must_use]
pub fn weather_rolled(m: &Match) -> bool {
    m.weather_ready
        .as_ref()
        .is_some_and(|ready| ready.len() >= TEAMS_BEFORE_WEATHER)
}

pub fn begin_coin_flip(m: &mut Match) -> Flow {
    m.sub_phase = Some(SubPhase::CoinFlip);
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::Setup,
        sub_phase: m.sub_phase,
        active_team: None,
    }))
}

#[must_use]
pub const fn can_coin_flip(m: &Match) -> bool {
    !has_game_started(m) && m.turn.number == 0
}

pub fn toss_coin(m: &mut Match) -> Flow {
    assert_pregame_purchases_complete(m)?;
    let side = m.dice.die(COIN_SIDES);
    let (heads, tails) = m.pair()?;
    let (word, winner) = if side == 1 {
        ("heads", heads)
    } else {
        ("tails", tails)
    };
    let description = format!("Coin Toss: {word}, {} wins", m.team(winner)?.name());
    m.emit(Event::DiceRoll(Rolled {
        roll_type: "Coin Toss".into(),
        dice_type: "1d2".into(),
        value: Json::Whole(i64::from(side)),
        total: side,
        description,
        result_state: "none".into(),
        team: Some(winner),
        context: None,
        seed: None,
    }))
}

pub fn start_setup(m: &mut Match, kicking_team: Option<TeamId>) -> Flow {
    assert_pregame_purchases_complete(m)?;
    master_chef::roll_master_chefs(m)?;
    setup_manager::start_setup(m, kicking_team)
}

pub fn start_game(m: &mut Match, kicking_team: TeamId) -> Flow {
    master_chef::roll_master_chefs(m)?;
    reroll_arbiter::begin_half(m)?;
    let kicking_team = m
        .kick
        .as_ref()
        .map_or(kicking_team, |kick| kick.kicking_team);
    turn_manager::start_game(m, kicking_team)
}
