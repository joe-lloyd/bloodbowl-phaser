use crate::state::words::{MatchType, Venue};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TableId {
    Sevens,
    StreetBowl,
    BeachBowl,
    GutterStreet,
    GutterSewer,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InjuryTable {
    Sevens,
    BeachBowl,
    Standard,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KickDeviation {
    LowerOf2D6,
    D6,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ThrowInDistance {
    D6Plus2,
    TwoD6,
    D6,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FoulRetribution {
    None,
    Rock,
    Sand,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SecretWeapons {
    Referee,
    OneDrive,
    StreetCrowd,
    GutterCrowd,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StallingPenalty {
    Crowd,
    Bottle,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ArmourRules {
    pub knocked_down_or_falls_over: i32,
    pub wall_push: i32,
    pub failed_dodge_or_rush: Option<i32>,
    pub foul: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[expect(
    clippy::struct_excessive_bools,
    reason = "each one is a separate rule of the format"
)]
pub struct FormatRules {
    pub ball_count: i32,
    pub do_rerolls_refill_at_half: bool,
    pub does_team_mate_throw_use_pass: bool,
    pub may_passes_target_rivals: bool,
    pub is_scored_in_points: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SetupRules {
    pub max_on_pitch: i32,
    pub min_on_line_of_scrimmage: i32,
    pub max_per_wide_zone: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StaffRules {
    pub has_apothecary: bool,
    pub has_assistant_coaches: bool,
    pub has_cheerleaders: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rules {
    pub first_venue: Venue,
    pub venue_count: usize,
    pub format: FormatRules,
    pub turns_per_half: i32,
    pub setup: SetupRules,
    pub staff: StaffRules,
    pub short_injuries: InjuryTable,
    pub lasting_injuries: InjuryTable,
    pub kick_deviation: KickDeviation,
    pub throw_in_distance: ThrowInDistance,
    pub ball_bounces: i32,
    pub armour: ArmourRules,
    pub has_referee: bool,
    pub foul_retribution: FoulRetribution,
    pub rush_target: i32,
    pub secret_weapons: SecretWeapons,
    pub stalling_penalty: StallingPenalty,
}

const NO_ARMOUR_CHANGE: ArmourRules = ArmourRules {
    knocked_down_or_falls_over: 0,
    wall_push: 0,
    failed_dodge_or_rush: None,
    foul: 0,
};
const COBBLES: ArmourRules = ArmourRules {
    knocked_down_or_falls_over: 1,
    wall_push: 1,
    ..NO_ARMOUR_CHANGE
};
const ONE_BALL: FormatRules = FormatRules {
    ball_count: 1,
    do_rerolls_refill_at_half: true,
    does_team_mate_throw_use_pass: false,
    may_passes_target_rivals: true,
    is_scored_in_points: false,
};
const ALL_STAFF: StaffRules = StaffRules {
    has_apothecary: true,
    has_assistant_coaches: true,
    has_cheerleaders: true,
};
const NO_STAFF: StaffRules = StaffRules {
    has_apothecary: false,
    has_assistant_coaches: false,
    has_cheerleaders: false,
};
const SEVENS_RULES: Rules = Rules {
    first_venue: Venue::Stadium,
    venue_count: 1,
    format: ONE_BALL,
    turns_per_half: 6,
    setup: SetupRules {
        max_on_pitch: 7,
        min_on_line_of_scrimmage: 3,
        max_per_wide_zone: 1,
    },
    staff: ALL_STAFF,
    short_injuries: InjuryTable::Sevens,
    lasting_injuries: InjuryTable::Standard,
    kick_deviation: KickDeviation::LowerOf2D6,
    throw_in_distance: ThrowInDistance::D6Plus2,
    ball_bounces: 1,
    armour: NO_ARMOUR_CHANGE,
    has_referee: true,
    foul_retribution: FoulRetribution::None,
    rush_target: 2,
    secret_weapons: SecretWeapons::Referee,
    stalling_penalty: StallingPenalty::Crowd,
};

static SEVENS: Rules = SEVENS_RULES;
static STREET_BOWL: Rules = Rules {
    first_venue: Venue::Street,
    setup: SetupRules {
        min_on_line_of_scrimmage: 1,
        ..SEVENS_RULES.setup
    },
    staff: NO_STAFF,
    kick_deviation: KickDeviation::D6,
    throw_in_distance: ThrowInDistance::TwoD6,
    ball_bounces: 2,
    armour: COBBLES,
    has_referee: false,
    foul_retribution: FoulRetribution::Rock,
    secret_weapons: SecretWeapons::StreetCrowd,
    ..SEVENS_RULES
};
static BEACH_BOWL: Rules = Rules {
    first_venue: Venue::Beach,
    setup: SetupRules {
        min_on_line_of_scrimmage: 2,
        ..SEVENS_RULES.setup
    },
    staff: StaffRules {
        has_apothecary: false,
        ..ALL_STAFF
    },
    short_injuries: InjuryTable::BeachBowl,
    lasting_injuries: InjuryTable::BeachBowl,
    throw_in_distance: ThrowInDistance::D6,
    ball_bounces: 0,
    armour: ArmourRules {
        knocked_down_or_falls_over: 1,
        wall_push: 0,
        failed_dodge_or_rush: Some(-1),
        foul: 1,
    },
    foul_retribution: FoulRetribution::Sand,
    rush_target: 3,
    secret_weapons: SecretWeapons::OneDrive,
    ..SEVENS_RULES
};
static GUTTER_BOWL: Rules = Rules {
    first_venue: Venue::GutterStreet,
    venue_count: 2,
    setup: SetupRules {
        max_per_wide_zone: 2,
        ..SEVENS_RULES.setup
    },
    staff: NO_STAFF,
    kick_deviation: KickDeviation::D6,
    throw_in_distance: ThrowInDistance::TwoD6,
    ball_bounces: 2,
    armour: ArmourRules {
        wall_push: 0,
        ..COBBLES
    },
    has_referee: false,
    secret_weapons: SecretWeapons::GutterCrowd,
    stalling_penalty: StallingPenalty::Bottle,
    ..SEVENS_RULES
};
static DEATHBOWL: Rules = Rules {
    first_venue: Venue::Deathbowl,
    format: FormatRules {
        ball_count: 2,
        do_rerolls_refill_at_half: false,
        does_team_mate_throw_use_pass: true,
        may_passes_target_rivals: false,
        is_scored_in_points: true,
    },
    setup: SetupRules {
        max_per_wide_zone: 0,
        ..SEVENS_RULES.setup
    },
    staff: StaffRules {
        has_apothecary: true,
        ..NO_STAFF
    },
    ..SEVENS_RULES
};

pub(super) const fn rules_of(game_type: MatchType) -> &'static Rules {
    match game_type {
        MatchType::Sevens => &SEVENS,
        MatchType::StreetBowl => &STREET_BOWL,
        MatchType::BeachBowl => &BEACH_BOWL,
        MatchType::GutterBowl => &GUTTER_BOWL,
        MatchType::Deathbowl => &DEATHBOWL,
    }
}
