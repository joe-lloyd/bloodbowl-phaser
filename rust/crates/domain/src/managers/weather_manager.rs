use alloc::string::String;

use crate::{
    events::{Event, LogEntry, LogEntryCategory},
    game::{Flow, Match},
    json::Json,
    rules::weather::{roll_for_weather, weather_description, weather_for_roll},
    state::words::Weather,
};

static WEATHER_EFFECT: [(Weather, &str); 5] = [
    (
        Weather::SwelteringHeat,
        "At the end of each drive, roll a D3: each coach picks that many of their players on the pitch at random, and they miss the next drive in the Reserves.",
    ),
    (
        Weather::VerySunny,
        "The glare gives passers a -1 penalty to Passing rolls.",
    ),
    (Weather::Nice, "Perfect conditions — no effect on play."),
    (
        Weather::PouringRain,
        "The pitch is slick — Pick Up, Catch and Interception rolls all take a -1 penalty.",
    ),
    (
        Weather::Blizzard,
        "Freezing and near-blind — only Quick and Short passes may be attempted, and Rushing takes a -1 penalty.",
    ),
];

fn effect_of(weather: Weather) -> String {
    WEATHER_EFFECT
        .iter()
        .find(|(known, _)| *known == weather)
        .map_or_else(
            || String::from(weather.word()) + ": " + weather_description(weather) + ".",
            |(_, effect)| (*effect).into(),
        )
}

pub fn roll_weather(m: &mut Match) -> Flow<Weather> {
    let roll = match m.forecast.take() {
        Some(forecast) => m.settle_2d6("Weather", roll_for_weather(&m.format, forecast))?,
        None => m.roll_2d6("Weather", None)?,
    };
    let weather = weather_for_roll(&m.format, roll);
    m.weather = weather;
    m.emit(Event::LogEntry(LogEntry {
        category: LogEntryCategory::Weather,
        headline: weather.word().into(),
        detail: Some(effect_of(weather)),
        roll: Some(Json::Whole(roll.into())),
        team: None,
    }))?;
    m.emit(Event::WeatherChanged(weather.word().into()))?;
    Ok(weather)
}
