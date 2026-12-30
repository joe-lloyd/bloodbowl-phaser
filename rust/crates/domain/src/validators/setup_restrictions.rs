use alloc::{
    string::{String, ToString},
    vec::Vec,
};

use crate::state::{
    setup::{Restriction, WideZoneCount},
    words::RestrictionId,
};

#[derive(Clone, Debug, PartialEq)]
pub struct ValidationResult {
    pub valid: bool,
    pub errors: Vec<String>,
    pub restrictions: Vec<Restriction>,
}

#[derive(Clone, Copy, Debug)]
pub struct SetupFacts {
    pub placed_count: i32,
    pub unique_count: i32,
    pub required_count: i32,
    pub maximum_count: i32,
    pub configured_maximum: i32,
    pub available_count: i32,
    pub top_wide_count: i32,
    pub bottom_wide_count: i32,
    pub on_centre_los: i32,
    pub is_in_neutral_zone: bool,
    pub is_in_setup_area: bool,
    pub min_on_los: i32,
    pub max_per_wide_zone: i32,
}

#[must_use]
pub fn short_handed_message(min_on_los: i32) -> String {
    let least = if min_on_los == 3 {
        "three".into()
    } else {
        min_on_los.to_string()
    };
    String::from("A team with fewer than ")
        + &least
        + " available players must place every player in Centre Field on its Line of Scrimmage."
}

#[derive(Clone, Copy)]
pub(super) struct Check {
    pub id: RestrictionId,
    pub satisfied: bool,
    pub satisfiable: bool,
}

pub(super) const fn placement_checks(facts: SetupFacts) -> [Check; 5] {
    [
        Check {
            id: RestrictionId::NeutralZone,
            satisfied: !facts.is_in_neutral_zone,
            satisfiable: true,
        },
        Check {
            id: RestrictionId::SetupArea,
            satisfied: facts.is_in_setup_area,
            satisfiable: true,
        },
        Check {
            id: RestrictionId::DuplicateSquare,
            satisfied: facts.unique_count == facts.placed_count,
            satisfiable: true,
        },
        Check {
            id: RestrictionId::MaxSeven,
            satisfied: facts.placed_count <= facts.maximum_count,
            satisfiable: true,
        },
        Check {
            id: RestrictionId::WideZoneLimit,
            satisfied: facts.top_wide_count <= facts.max_per_wide_zone
                && facts.bottom_wide_count <= facts.max_per_wide_zone,
            satisfiable: true,
        },
    ]
}

fn wide_zone_message(most: i32) -> String {
    if most == 1 {
        "Only one player may be set up in each Wide Zone.".into()
    } else {
        String::from("At most ") + &most.to_string() + " players may be set up in each Wide Zone."
    }
}

fn wide_zone_summary(facts: SetupFacts) -> String {
    String::from("Wide zones: at most ")
        + &facts.max_per_wide_zone.to_string()
        + " each (top "
        + &facts.top_wide_count.to_string()
        + ", bottom "
        + &facts.bottom_wide_count.to_string()
        + ")"
}

fn line_message(min_on_los: i32) -> String {
    match min_on_los {
        3 => "At least three players must stand in Centre Field directly adjacent to the Line of Scrimmage.".into(),
        1 => "At least one player must stand in Centre Field on the Line of Scrimmage.".into(),
        _ => String::from("At least ") + &min_on_los.to_string() + " players must stand in Centre Field on the Line of Scrimmage.",
    }
}

fn line_summary(placed: i32, required: i32) -> String {
    String::from("Line of scrimmage ") + &placed.to_string() + "/" + &required.to_string()
}

pub(super) const fn confirmation_checks(facts: SetupFacts) -> [Check; 3] {
    let SetupFacts {
        on_centre_los,
        min_on_los,
        required_count,
        placed_count,
        ..
    } = facts;
    let is_short_handed = required_count < min_on_los;
    let is_all_on_line = placed_count == on_centre_los && on_centre_los == required_count;
    [
        Check {
            id: RestrictionId::LineOfScrimmage,
            satisfied: on_centre_los >= min_on_los,
            satisfiable: facts.available_count >= min_on_los,
        },
        Check {
            id: RestrictionId::ShortHandedLine,
            satisfied: !is_short_handed || is_all_on_line,
            satisfiable: is_short_handed,
        },
        Check {
            id: RestrictionId::RequiredPlayerCount,
            satisfied: placed_count >= required_count && placed_count <= facts.maximum_count,
            satisfiable: true,
        },
    ]
}

fn count_message(facts: SetupFacts) -> String {
    let SetupFacts {
        maximum_count,
        required_count,
        configured_maximum,
        ..
    } = facts;
    if maximum_count > required_count {
        let extra = maximum_count.abs_diff(required_count);
        return String::from("Swarming allows up to ")
            + &extra.to_string()
            + " additional Linemen; the confirmed formation stays in place.";
    }
    if required_count == configured_maximum {
        return String::from("Set up exactly ")
            + &configured_maximum.to_string()
            + " players; extras remain in Reserves.";
    }
    String::from("Set up all ") + &required_count.to_string() + " available players."
}

fn count_summary(facts: SetupFacts) -> String {
    let SetupFacts {
        placed_count,
        maximum_count,
        required_count,
        ..
    } = facts;
    let placed = String::from("Players placed ") + &placed_count.to_string();
    if maximum_count > required_count {
        placed + " · allowed " + &required_count.to_string() + " to " + &maximum_count.to_string()
    } else {
        placed + "/" + &required_count.to_string()
    }
}

pub(super) fn message(id: RestrictionId, facts: SetupFacts) -> String {
    match id {
        RestrictionId::NeutralZone => {
            "Neither team may set up between the Lines of Scrimmage.".into()
        }
        RestrictionId::SetupArea => {
            "Players must stay between their own End Zone and Line of Scrimmage.".into()
        }
        RestrictionId::DuplicateSquare => "Only one player may occupy a pitch square.".into(),
        RestrictionId::MaxSeven => {
            String::from("A maximum of ")
                + &facts.maximum_count.to_string()
                + " players may be set up."
        }
        RestrictionId::WideZoneLimit => wide_zone_message(facts.max_per_wide_zone),
        RestrictionId::LineOfScrimmage => line_message(facts.min_on_los),
        RestrictionId::ShortHandedLine => short_handed_message(facts.min_on_los),
        RestrictionId::RequiredPlayerCount => count_message(facts),
        RestrictionId::TeamCaptain | RestrictionId::ConcessionDecision => id.word().into(),
    }
}

pub(super) fn summary(id: RestrictionId, facts: SetupFacts) -> Option<String> {
    match id {
        RestrictionId::WideZoneLimit => Some(wide_zone_summary(facts)),
        RestrictionId::LineOfScrimmage => Some(line_summary(facts.on_centre_los, facts.min_on_los)),
        RestrictionId::ShortHandedLine => {
            Some(line_summary(facts.on_centre_los, facts.required_count))
        }
        RestrictionId::RequiredPlayerCount => Some(count_summary(facts)),
        RestrictionId::NeutralZone
        | RestrictionId::SetupArea
        | RestrictionId::DuplicateSquare
        | RestrictionId::MaxSeven
        | RestrictionId::TeamCaptain
        | RestrictionId::ConcessionDecision => None,
    }
}

pub(super) fn describe(checks: impl Iterator<Item = Check>, facts: SetupFacts) -> Vec<Restriction> {
    checks
        .map(
            |Check {
                 id,
                 satisfied,
                 satisfiable,
             }| Restriction {
                id,
                satisfied,
                satisfiable,
                message: message(id, facts),
                summary: summary(id, facts),
                wide_zones: (id == RestrictionId::WideZoneLimit).then_some(WideZoneCount {
                    top: facts.top_wide_count,
                    bottom: facts.bottom_wide_count,
                }),
            },
        )
        .collect()
}

#[must_use]
pub fn setup_validation(restrictions: Vec<Restriction>) -> ValidationResult {
    let missed = restrictions
        .iter()
        .filter(|rule| rule.satisfiable && !rule.satisfied);
    let errors: Vec<String> = missed.map(|rule| rule.message.clone()).collect();
    ValidationResult {
        valid: errors.is_empty(),
        errors,
        restrictions,
    }
}

#[cfg(test)]
mod tests {
    use super::{SetupFacts, confirmation_checks, count_message};
    use crate::state::words::RestrictionId::{LineOfScrimmage, ShortHandedLine};

    fn line_facts() -> SetupFacts {
        SetupFacts {
            placed_count: 3,
            unique_count: 3,
            required_count: 3,
            maximum_count: 7,
            configured_maximum: 7,
            available_count: 3,
            top_wide_count: 0,
            bottom_wide_count: 0,
            on_centre_los: 3,
            is_in_neutral_zone: false,
            is_in_setup_area: true,
            min_on_los: 3,
            max_per_wide_zone: 2,
        }
    }

    #[test]
    fn swarming_counts_the_difference_across_the_whole_input_range() {
        let mut facts = SetupFacts {
            placed_count: 7,
            unique_count: 7,
            required_count: 7,
            maximum_count: 9,
            configured_maximum: 7,
            available_count: 9,
            top_wide_count: 1,
            bottom_wide_count: 1,
            on_centre_los: 3,
            is_in_neutral_zone: false,
            is_in_setup_area: true,
            min_on_los: 3,
            max_per_wide_zone: 1,
        };
        assert!(count_message(facts).contains("up to 2 additional Linemen"));
        facts.maximum_count = i32::MAX;
        facts.required_count = i32::MIN;
        assert!(count_message(facts).contains("up to 4294967295 additional Linemen"));
    }

    #[test]
    fn exactly_the_minimum_required_count_is_not_short_handed() {
        let mut facts = line_facts();
        facts.available_count = 7;
        let [line, short_handed, _] = confirmation_checks(facts);
        assert_eq!(line.id, LineOfScrimmage);
        assert!(line.satisfied);
        assert!(line.satisfiable);
        assert_eq!(short_handed.id, ShortHandedLine);
        assert!(short_handed.satisfied);
        assert!(!short_handed.satisfiable);
    }

    #[test]
    fn exactly_the_minimum_available_count_can_satisfy_the_line_requirement() {
        let [line, ..] = confirmation_checks(line_facts());
        assert_eq!(line.id, LineOfScrimmage);
        assert!(line.satisfiable);
    }
}
