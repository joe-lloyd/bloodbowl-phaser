use crate::{
    rules::pass_range::PassType,
    state::words::Weather,
    variants::{Format, TableId},
};

struct Column {
    two: Weather,
    three: Weather,
    normal: Weather,
    eleven: Weather,
    twelve: Weather,
}

const SEVENS: Column = Column {
    two: Weather::SwelteringHeat,
    three: Weather::VerySunny,
    normal: Weather::Nice,
    eleven: Weather::PouringRain,
    twelve: Weather::Blizzard,
};

const fn column(table: TableId) -> Column {
    match table {
        TableId::Sevens => SEVENS,
        TableId::StreetBowl => Column {
            two: Weather::Smog,
            three: Weather::Wind,
            normal: Weather::Normal,
            eleven: Weather::Rain,
            twelve: Weather::Snow,
        },
        TableId::BeachBowl => Column { twelve: Weather::TropicalStorm, ..SEVENS },
        TableId::GutterStreet => Column {
            two: Weather::CloudsOfSmog,
            three: Weather::HowlingWinds,
            normal: Weather::ANormalDay,
            eleven: Weather::SuddenDownpour,
            twelve: Weather::AStormyNight,
        },
        TableId::GutterSewer => Column {
            two: Weather::UnbearableStench,
            three: Weather::SpiltSewage,
            normal: Weather::NoMoreDisgustingThanUsual,
            eleven: Weather::ItsGettingWarm,
            twelve: Weather::UndergroundHeatwave,
        },
    }
}

#[must_use]
pub const fn normal_weather(format: &Format) -> Weather {
    column(format.kickoff_table()).normal
}

#[must_use]
pub const fn weather_for_roll(format: &Format, total: i32) -> Weather {
    let column = column(format.kickoff_table());
    match total {
        2 => column.two,
        3 => column.three,
        11 => column.eleven,
        12 => column.twelve,
        _ => column.normal,
    }
}

#[must_use]
pub fn roll_for_weather(format: &Format, weather: Weather) -> i32 {
    [2, 3, 11, 12]
        .into_iter()
        .find(|&total| weather_for_roll(format, total) == weather)
        .unwrap_or(7)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WeatherEffects {
    pub passing_ability: i32,
    pub ball_handling: i32,
    pub pick_up: i32,
    pub catching: i32,
    pub rush: i32,
    pub pass_types: &'static [PassType],
    pub is_kickoff_touchback: bool,
}

const SHORT_PASSES: &[PassType] = &[PassType::QuickPass, PassType::ShortPass];

const NO_EFFECT: WeatherEffects = WeatherEffects {
    passing_ability: 0,
    ball_handling: 0,
    pick_up: 0,
    catching: 0,
    rush: 0,
    pass_types: PassType::ALL,
    is_kickoff_touchback: false,
};

#[must_use]
pub const fn weather_effects(weather: Weather) -> WeatherEffects {
    match weather {
        Weather::SwelteringHeat
        | Weather::Nice
        | Weather::Normal
        | Weather::ANormalDay
        | Weather::UnbearableStench
        | Weather::NoMoreDisgustingThanUsual
        | Weather::UndergroundHeatwave => NO_EFFECT,
        Weather::VerySunny | Weather::Wind | Weather::HowlingWinds => WeatherEffects { passing_ability: -1, ..NO_EFFECT },
        Weather::PouringRain | Weather::Rain => WeatherEffects { ball_handling: -1, ..NO_EFFECT },
        Weather::Blizzard | Weather::Snow => WeatherEffects { rush: -1, pass_types: SHORT_PASSES, ..NO_EFFECT },
        Weather::Smog => WeatherEffects { pass_types: &[PassType::QuickPass], ..NO_EFFECT },
        Weather::TropicalStorm => {
            WeatherEffects { pass_types: SHORT_PASSES, is_kickoff_touchback: true, ..NO_EFFECT }
        }
        Weather::CloudsOfSmog => WeatherEffects { pass_types: SHORT_PASSES, ..NO_EFFECT },
        Weather::SuddenDownpour | Weather::AStormyNight => WeatherEffects { rush: -1, pick_up: -1, ..NO_EFFECT },
        Weather::SpiltSewage => WeatherEffects { rush: -2, ..NO_EFFECT },
        Weather::ItsGettingWarm => WeatherEffects { pick_up: -1, catching: -1, ..NO_EFFECT },
    }
}

#[must_use]
pub const fn pick_up_weather(weather: Weather) -> i32 {
    let effects = weather_effects(weather);
    effects.ball_handling.saturating_add(effects.pick_up)
}

#[must_use]
pub const fn catch_weather(weather: Weather) -> i32 {
    let effects = weather_effects(weather);
    effects.ball_handling.saturating_add(effects.catching)
}

#[must_use]
pub const fn weather_description(weather: Weather) -> &'static str {
    match weather {
        Weather::Nice | Weather::Normal | Weather::ANormalDay | Weather::NoMoreDisgustingThanUsual => {
            "No effect on play"
        }
        Weather::VerySunny | Weather::Wind | Weather::HowlingWinds => "-1 passing",
        Weather::PouringRain | Weather::Rain => "-1 pick-up, catch and interception",
        Weather::Blizzard | Weather::Snow => "-1 rush; quick and short passes only",
        Weather::SwelteringHeat => "D3 players per team miss the next drive",
        Weather::Smog => "a D6 per coach before each kick-off: 1 fields 6, 6 fields 8; quick passes only",
        Weather::TropicalStorm => "every kick-off is a touchback; quick and short passes only",
        Weather::CloudsOfSmog => "quick and short passes only",
        Weather::SuddenDownpour => "-1 rush and pick-up",
        Weather::AStormyNight => {
            "-1 rush and pick-up; a D6 of 1 at the end of each turn knocks a random player over"
        }
        Weather::UnbearableStench => "a random standing player is Placed Prone at the end of each turn",
        Weather::SpiltSewage => "-2 rush",
        Weather::ItsGettingWarm => "-1 pick-up and catch",
        Weather::UndergroundHeatwave => "at the end of each drive a D6 of 1 keeps a player out of the next drive",
    }
}
