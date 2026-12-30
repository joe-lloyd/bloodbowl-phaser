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

const fn broken(id: RestrictionId, message: String) -> Restriction {
    Restriction {
        id,
        satisfied: false,
        message,
        summary: None,
        wide_zones: None,
        satisfiable: true,
    }
}

fn area_restrictions(facts: SetupFacts) -> [Restriction; 4] {
    [
        Restriction {
            satisfied: !facts.is_in_neutral_zone,
            ..broken(
                RestrictionId::NeutralZone,
                "Neither team may set up between the Lines of Scrimmage.".into(),
            )
        },
        Restriction {
            satisfied: facts.is_in_setup_area,
            ..broken(
                RestrictionId::SetupArea,
                "Players must stay between their own End Zone and Line of Scrimmage.".into(),
            )
        },
        Restriction {
            satisfied: facts.unique_count == facts.placed_count,
            ..broken(
                RestrictionId::DuplicateSquare,
                "Only one player may occupy a pitch square.".into(),
            )
        },
        Restriction {
            satisfied: facts.placed_count <= facts.maximum_count,
            ..broken(
                RestrictionId::MaxSeven,
                String::from("A maximum of ")
                    + &facts.maximum_count.to_string()
                    + " players may be set up.",
            )
        },
    ]
}

fn wide_zone_restriction(facts: SetupFacts) -> Restriction {
    let SetupFacts {
        top_wide_count: top,
        bottom_wide_count: bottom,
        max_per_wide_zone: most,
        ..
    } = facts;
    let message = if most == 1 {
        "Only one player may be set up in each Wide Zone.".into()
    } else {
        String::from("At most ") + &most.to_string() + " players may be set up in each Wide Zone."
    };
    Restriction {
        satisfied: top <= most && bottom <= most,
        summary: Some(
            String::from("Wide zones: at most ")
                + &most.to_string()
                + " each (top "
                + &top.to_string()
                + ", bottom "
                + &bottom.to_string()
                + ")",
        ),
        wide_zones: Some(WideZoneCount { top, bottom }),
        ..broken(RestrictionId::WideZoneLimit, message)
    }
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

fn line_restrictions(facts: SetupFacts) -> [Restriction; 2] {
    let SetupFacts {
        on_centre_los,
        min_on_los,
        required_count,
        ..
    } = facts;
    let is_short_handed = required_count < min_on_los;
    let is_all_on_line = facts.placed_count == on_centre_los && on_centre_los == required_count;
    [
        Restriction {
            satisfied: on_centre_los >= min_on_los,
            summary: Some(line_summary(on_centre_los, min_on_los)),
            satisfiable: facts.available_count >= min_on_los,
            ..broken(RestrictionId::LineOfScrimmage, line_message(min_on_los))
        },
        Restriction {
            satisfied: !is_short_handed || is_all_on_line,
            summary: Some(line_summary(on_centre_los, required_count)),
            satisfiable: is_short_handed,
            ..broken(
                RestrictionId::ShortHandedLine,
                short_handed_message(min_on_los),
            )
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

fn count_restriction(facts: SetupFacts) -> Restriction {
    let SetupFacts {
        placed_count,
        maximum_count,
        required_count,
        ..
    } = facts;
    let placed = String::from("Players placed ") + &placed_count.to_string();
    let summary = if maximum_count > required_count {
        placed + " · allowed " + &required_count.to_string() + " to " + &maximum_count.to_string()
    } else {
        placed + "/" + &required_count.to_string()
    };
    Restriction {
        satisfied: placed_count >= required_count && placed_count <= maximum_count,
        summary: Some(summary),
        ..broken(RestrictionId::RequiredPlayerCount, count_message(facts))
    }
}

#[must_use]
pub fn setup_restrictions(facts: SetupFacts) -> Vec<Restriction> {
    area_restrictions(facts)
        .into_iter()
        .chain([wide_zone_restriction(facts)])
        .chain(line_restrictions(facts))
        .chain([count_restriction(facts)])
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
    use super::{SetupFacts, count_message};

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
}
