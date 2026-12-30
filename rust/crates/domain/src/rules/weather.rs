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
        TableId::BeachBowl => Column {
            twelve: Weather::TropicalStorm,
            ..SEVENS
        },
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

const fn pass_types(weather: Weather) -> &'static [PassType] {
    if matches!(weather, Weather::Smog) {
        &[PassType::QuickPass]
    } else if matches!(
        weather,
        Weather::Blizzard | Weather::Snow | Weather::TropicalStorm | Weather::CloudsOfSmog
    ) {
        SHORT_PASSES
    } else {
        PassType::ALL
    }
}

#[must_use]
pub const fn weather_effects(weather: Weather) -> WeatherEffects {
    let calm = WeatherEffects {
        pass_types: pass_types(weather),
        is_kickoff_touchback: matches!(weather, Weather::TropicalStorm),
        ..NO_EFFECT
    };
    match weather {
        Weather::VerySunny | Weather::Wind | Weather::HowlingWinds => WeatherEffects {
            passing_ability: -1,
            ..calm
        },
        Weather::PouringRain | Weather::Rain => WeatherEffects {
            ball_handling: -1,
            ..calm
        },
        Weather::Blizzard | Weather::Snow => WeatherEffects { rush: -1, ..calm },
        Weather::SuddenDownpour | Weather::AStormyNight => WeatherEffects {
            rush: -1,
            pick_up: -1,
            ..calm
        },
        Weather::SpiltSewage => WeatherEffects { rush: -2, ..calm },
        Weather::ItsGettingWarm => WeatherEffects {
            pick_up: -1,
            catching: -1,
            ..calm
        },
        Weather::SwelteringHeat
        | Weather::Nice
        | Weather::Normal
        | Weather::ANormalDay
        | Weather::UnbearableStench
        | Weather::NoMoreDisgustingThanUsual
        | Weather::UndergroundHeatwave
        | Weather::Smog
        | Weather::TropicalStorm
        | Weather::CloudsOfSmog => calm,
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

const DESCRIPTIONS: &[(Weather, &str)] = &[
    (Weather::VerySunny, "-1 passing"),
    (Weather::Wind, "-1 passing"),
    (Weather::HowlingWinds, "-1 passing"),
    (Weather::PouringRain, "-1 pick-up, catch and interception"),
    (Weather::Rain, "-1 pick-up, catch and interception"),
    (Weather::Blizzard, "-1 rush; quick and short passes only"),
    (Weather::Snow, "-1 rush; quick and short passes only"),
    (
        Weather::SwelteringHeat,
        "D3 players per team miss the next drive",
    ),
    (
        Weather::Smog,
        "a D6 per coach before each kick-off: 1 fields 6, 6 fields 8; quick passes only",
    ),
    (
        Weather::TropicalStorm,
        "every kick-off is a touchback; quick and short passes only",
    ),
    (Weather::CloudsOfSmog, "quick and short passes only"),
    (Weather::SuddenDownpour, "-1 rush and pick-up"),
    (
        Weather::AStormyNight,
        "-1 rush and pick-up; a D6 of 1 at the end of each turn knocks a random player over",
    ),
    (
        Weather::UnbearableStench,
        "a random standing player is Placed Prone at the end of each turn",
    ),
    (Weather::SpiltSewage, "-2 rush"),
    (Weather::ItsGettingWarm, "-1 pick-up and catch"),
    (
        Weather::UndergroundHeatwave,
        "at the end of each drive a D6 of 1 keeps a player out of the next drive",
    ),
];

#[must_use]
pub fn weather_description(weather: Weather) -> &'static str {
    let described = DESCRIPTIONS.iter().find(|(known, _)| *known == weather);
    described.map_or("No effect on play", |(_, text)| text)
}
