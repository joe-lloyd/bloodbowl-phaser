use alloc::format;

use crate::{
    game::{Flow, fault},
    kickoff::{
        kickoff_events::KICKOFF_EVENT_MEANING,
        variant_event_meanings::{FAN_FACTOR_REROLL_MEANING, VARIANT_EVENT_MEANING},
    },
    state::kick::KickoffEvent,
    table::entry_of,
    variants::{Format, TableId},
};

type TableRolls = [KickoffEvent; 11];

const LOWEST_ROLL: i32 = 2;

static SEVENS: TableRolls = [
    KickoffEvent::GetTheRef,
    KickoffEvent::TimeOut,
    KickoffEvent::AlertDefence,
    KickoffEvent::HighKick,
    KickoffEvent::CheeringFans,
    KickoffEvent::BrilliantCoaching,
    KickoffEvent::ChangingWeather,
    KickoffEvent::QuickSnap,
    KickoffEvent::Charge,
    KickoffEvent::DodgySnack,
    KickoffEvent::PitchInvasion,
];

static STREET_BOWL: TableRolls = [
    KickoffEvent::LooseMasonry,
    KickoffEvent::Riot,
    KickoffEvent::StrayPony,
    KickoffEvent::HighKick,
    KickoffEvent::CheeringFans,
    KickoffEvent::BrilliantCoaching,
    KickoffEvent::ChangingWeather,
    KickoffEvent::PotionPeddler,
    KickoffEvent::Blitz,
    KickoffEvent::ThrowABomb,
    KickoffEvent::Guards,
];

static BEACH_BOWL: TableRolls = [
    KickoffEvent::HighTide,
    KickoffEvent::Rousted,
    KickoffEvent::LostBall,
    KickoffEvent::HighKick,
    KickoffEvent::Samba,
    KickoffEvent::BrilliantCoaching,
    KickoffEvent::ChangingWeather,
    KickoffEvent::Jellyfish,
    KickoffEvent::SeagullAttack,
    KickoffEvent::Charge,
    KickoffEvent::MonsterWave,
];

static GUTTER_STREET: TableRolls = [
    KickoffEvent::FallingRoofTiles,
    KickoffEvent::GutterRiot,
    KickoffEvent::QuickAttack,
    KickoffEvent::RogueWashingLine,
    KickoffEvent::RoundOnUs,
    KickoffEvent::CheeringFans,
    KickoffEvent::ChangingWeather,
    KickoffEvent::LooseDogs,
    KickoffEvent::BlackMarketDealer,
    KickoffEvent::FuriousNeighbour,
    KickoffEvent::GuardsAreComing,
];

static GUTTER_SEWER: TableRolls = [
    KickoffEvent::TentacledTerror,
    KickoffEvent::GutterRiot,
    KickoffEvent::SuddenStink,
    KickoffEvent::Bats,
    KickoffEvent::GetReadyLads,
    KickoffEvent::CheeringFans,
    KickoffEvent::ChangingWeather,
    KickoffEvent::StickySludge,
    KickoffEvent::BlackMarketDealer,
    KickoffEvent::FreshSewage,
    KickoffEvent::SwarmOfRats,
];

static TABLES: [(TableId, &TableRolls); 5] = [
    (TableId::Sevens, &SEVENS),
    (TableId::StreetBowl, &STREET_BOWL),
    (TableId::BeachBowl, &BEACH_BOWL),
    (TableId::GutterStreet, &GUTTER_STREET),
    (TableId::GutterSewer, &GUTTER_SEWER),
];

fn rolls(format: &Format) -> impl Iterator<Item = (i32, KickoffEvent)> {
    let table = entry_of(&TABLES, &format.kickoff_table());
    (LOWEST_ROLL..).zip(table.into_iter().copied().flatten().copied())
}

pub fn kickoff_event_for_roll(format: &Format, roll: i32) -> Flow<KickoffEvent> {
    rolls(format).find(|(total, _)| *total == roll).map_or_else(
        || fault(format!("Invalid kickoff table roll: {roll}")),
        |(_, event)| Ok(event),
    )
}

#[must_use]
pub(crate) fn roll_for_kickoff_event(format: &Format, wanted: KickoffEvent) -> i32 {
    rolls(format)
        .find(|(_, event)| *event == wanted)
        .map_or(0, |(total, _)| total)
}

const HIGH_KICK_ANYWHERE: &str = "If the ball will land in the receiving half, one Open receiving player may be placed in that square.";

static STREET_MEANINGS: [(KickoffEvent, &str); 4] = [
    (KickoffEvent::HighKick, HIGH_KICK_ANYWHERE),
    (KickoffEvent::CheeringFans, FAN_FACTOR_REROLL_MEANING),
    (KickoffEvent::BrilliantCoaching, FAN_FACTOR_REROLL_MEANING),
    (
        KickoffEvent::ChangingWeather,
        "Roll new Street Bowl weather; on Normal the ball scatters three times before landing.",
    ),
];

static BEACH_MEANINGS: [(KickoffEvent, &str); 4] = [
    (KickoffEvent::HighKick, HIGH_KICK_ANYWHERE),
    (
        KickoffEvent::BrilliantCoaching,
        "D6 + Assistant Coaches per coach; the higher total gains a free team re-roll for this drive. A tie gives nothing.",
    ),
    (
        KickoffEvent::ChangingWeather,
        "Roll new Beach Bowl weather; on Perfect Conditions the ball scatters one extra square.",
    ),
    (
        KickoffEvent::Charge,
        "The kicking coach may give up to D3+1 Open players a free Move; one may Blitz and one may Throw Team-mate. Ends if anyone goes down.",
    ),
];

static GUTTER_STREET_MEANINGS: [(KickoffEvent, &str); 2] = [
    (KickoffEvent::CheeringFans, FAN_FACTOR_REROLL_MEANING),
    (
        KickoffEvent::ChangingWeather,
        "Roll new Street weather; on A Normal Day the ball scatters three times before landing.",
    ),
];

static GUTTER_SEWER_MEANINGS: [(KickoffEvent, &str); 2] = [
    (KickoffEvent::CheeringFans, FAN_FACTOR_REROLL_MEANING),
    (KickoffEvent::ChangingWeather, "Roll new Sewer weather."),
];

const fn table_meanings(table: TableId) -> &'static [(KickoffEvent, &'static str)] {
    match table {
        TableId::Sevens => &[],
        TableId::StreetBowl => &STREET_MEANINGS,
        TableId::BeachBowl => &BEACH_MEANINGS,
        TableId::GutterStreet => &GUTTER_STREET_MEANINGS,
        TableId::GutterSewer => &GUTTER_SEWER_MEANINGS,
    }
}

pub(crate) fn text_of(
    texts: &[(KickoffEvent, &'static str)],
    wanted: KickoffEvent,
) -> Option<&'static str> {
    texts
        .iter()
        .find(|(event, _)| *event == wanted)
        .map(|(_, text)| *text)
}

#[must_use]
pub(crate) fn has_table_meaning(format: &Format, event: KickoffEvent) -> bool {
    text_of(table_meanings(format.kickoff_table()), event).is_some()
}

#[must_use]
pub fn kickoff_event_meaning(format: &Format, event: KickoffEvent) -> &'static str {
    text_of(table_meanings(format.kickoff_table()), event)
        .or_else(|| text_of(&KICKOFF_EVENT_MEANING, event))
        .or_else(|| text_of(&VARIANT_EVENT_MEANING, event))
        .unwrap_or_default()
}
