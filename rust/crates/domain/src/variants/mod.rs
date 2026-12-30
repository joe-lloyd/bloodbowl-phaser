mod frames;
mod layouts;
mod rules;

pub use frames::{Arm, Frame, Heading, Span};
pub(crate) use layouts::Area;
pub use layouts::{Barricade, Layout, Obstacle, ObstacleKind, Surface};
pub use rules::{
    ArmourRules, FormatRules, FoulRetribution, InjuryTable, KickDeviation, Rules, SecretWeapons,
    StallingPenalty, TableId, ThrowInDistance,
};

use crate::state::words::{MatchType, Venue};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Format {
    pub game_type: MatchType,
    pub venue: Venue,
    pub rules: &'static Rules,
    pub layout: &'static Layout,
}

impl Format {
    #[must_use]
    pub fn of(game_type: Option<MatchType>, venue: Option<Venue>) -> Self {
        let game_type = game_type.unwrap_or(MatchType::Sevens);
        let rules = rules::rules_of(game_type);
        let venue = venue.unwrap_or(rules.first_venue);
        Self {
            game_type,
            venue,
            rules,
            layout: layouts::layout_of(venue),
        }
    }

    #[must_use]
    pub const fn kickoff_table(&self) -> TableId {
        match (self.game_type, self.venue) {
            (MatchType::StreetBowl, _) => TableId::StreetBowl,
            (MatchType::BeachBowl, _) => TableId::BeachBowl,
            (MatchType::GutterBowl, Venue::GutterSewer) => TableId::GutterSewer,
            (MatchType::GutterBowl, _) => TableId::GutterStreet,
            (MatchType::Sevens | MatchType::Deathbowl, _) => TableId::Sevens,
        }
    }
}
