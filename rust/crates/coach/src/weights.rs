use domain::state::words::MatchType;

macro_rules! weights {
    ($($field:ident = $name:literal $value:literal),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, PartialEq)]
        pub struct Weights { $(pub $field: f64),+ }

        pub const DEFAULT_WEIGHTS: Weights = Weights { $($field: $value),+ };

        impl Weights {
            fn weight_mut(&mut self, name: &str) -> Option<&mut f64> {
                match name { $($name => Some(&mut self.$field),)+ _ => None }
            }

            #[must_use]
            pub fn weight(&self, name: &str) -> Option<f64> {
                match name { $($name => Some(self.$field),)+ _ => None }
            }

            #[must_use]
            pub fn known_name(name: &str) -> Option<&'static str> {
                match name { $($name => Some($name),)+ _ => None }
            }
        }
    };
}

weights! {
    touchdown = "touchdown" 100.0,
    safe_score = "safeScore" 0.7,
    safe_move = "safeMove" 0.92,
    sure_block = "sureBlock" 0.8,
    pickup_min = "pickupMin" 0.33,
    pickup = "pickup" 45.0,
    advance = "advance" 8.0,
    carrier_marked = "carrierMarked" 30.0,
    cage_walk = "cageWalk" 1.0,
    carrier_threat = "carrierThreat" 4.0,
    sideline = "sideline" 30.0,
    wall_side = "wallSide" 10.0,
    cage_corner = "cageCorner" 4.0,
    cage_keep = "cageKeep" 20.0,
    carrier_pace = "carrierPace" 4.0,
    receiver = "receiver" 6.0,
    deep = "deep" 20.0,
    deep_crowd = "deepCrowd" 2.0,
    launch = "launch" 10.0,
    park = "park" 8.0,
    set_piece = "setPiece" 10.0,
    flank = "flank" 0.0,
    sideways = "sideways" 3.0,
    mark_carrier = "markCarrier" 16.0,
    assist = "assist" 8.0,
    screen = "screen" 9.0,
    chase = "chase" 11.0,
    knockdown = "knockdown" 12.0,
    carrier_knockdown = "carrierKnockdown" 75.0,
    stop_score = "stopScore" 0.5,
    casualty_hit = "casualtyHit" 40.0,
    cage_break = "cageBreak" 20.0,
    target_strength = "targetStrength" 1.0,
    scorer_down = "scorerDown" 40.0,
    scorer_out = "scorerOut" 50.0,
    scorer_near_ball = "scorerNearBall" 0.5,
    stopper_down = "stopperDown" 12.0,
    free_carrier = "freeCarrier" 12.0,
    lane = "lane" 0.0,
    turnover_base = "turnoverBase" 12.0,
    turnover_per_player = "turnoverPerPlayer" 6.0,
    turnover_rerolls = "turnoverRerolls" 0.0,
    turnover_carrier = "turnoverCarrier" 0.0,
    turnover_marker = "turnoverMarker" 16.0,
    turnover_behind = "turnoverBehind" 0.0,
    kept_back = "keptBack" 2.0,
    ball_loss = "ballLoss" 60.0,
    sent_off = "sentOff" 40.0,
    foul_knock_out = "foulKnockOut" 12.0,
    own_down = "ownDown" 12.0,
    loss_clock = "lossClock" 1.0,
    spare_loss = "spareLoss" 0.15,
    hit_clock = "hitClock" 0.0,
    late_progress = "lateProgress" 0.05,
    season_injury = "seasonInjury" 3.0,
    hurt_rate = "hurtRate" 0.04,
    send_off_rate = "sendOffRate" 0.0005,
    potion_boost = "potionBoost" 0.25,
    turnover_rate = "turnoverRate" 0.28,
    carrier_threat_rate = "carrierThreatRate" 0.05,
    end_in_contact = "endInContact" 3.0,
    stand_up = "standUp" 4.0,
    kick_depth = "kickDepth" 6.0,
    kick_wide = "kickWide" 0.0,
    last_turnover = "lastTurnover" 0.25,
    last_setup = "lastSetup" 0.5,
    point = "point" 0.0,
}

pub type Override = (&'static str, f64);

const STREET_BOWL: &[Override] = &[
    ("safeScore", 0.657),
    ("safeMove", 0.904),
    ("sureBlock", 0.83),
    ("pickupMin", 0.376),
    ("pickup", 54.9),
    ("advance", 9.77),
    ("carrierMarked", 36.6),
    ("cageWalk", 0.819),
    ("carrierThreat", 4.88),
    ("sideline", 24.6),
    ("wallSide", 8.19),
    ("cageCorner", 3.28),
    ("cageKeep", 24.4),
    ("carrierPace", 4.88),
    ("receiver", 7.32),
    ("deep", 16.4),
    ("deepCrowd", 2.44),
    ("launch", 8.19),
    ("park", 6.55),
    ("setPiece", 12.2),
    ("sideways", 3.66),
    ("markCarrier", 13.1),
    ("assist", 6.55),
    ("screen", 7.37),
    ("chase", 13.4),
    ("knockdown", 14.6),
    ("carrierKnockdown", 91.6),
    ("stopScore", 0.61),
    ("casualtyHit", 48.8),
    ("cageBreak", 24.4),
    ("targetStrength", 1.22),
    ("scorerDown", 32.8),
    ("scorerOut", 61.0),
    ("scorerNearBall", 0.61),
    ("stopperDown", 14.6),
    ("freeCarrier", 9.83),
    ("turnoverBase", 9.83),
    ("turnoverPerPlayer", 4.91),
    ("turnoverMarker", 19.5),
    ("keptBack", 1.64),
    ("ballLoss", 73.2),
    ("sentOff", 32.8),
    ("foulKnockOut", 9.83),
    ("ownDown", 9.83),
    ("lossClock", 0.819),
    ("spareLoss", 0.123),
    ("lateProgress", 0.041),
    ("seasonInjury", 3.66),
    ("hurtRate", 0.0328),
    ("sendOffRate", 0.00041),
    ("potionBoost", 0.205),
    ("turnoverRate", 0.229),
    ("carrierThreatRate", 0.061),
    ("endInContact", 2.46),
    ("standUp", 3.28),
    ("kickDepth", 4.91),
    ("lastTurnover", 0.305),
    ("lastSetup", 0.41),
];

const DEATHBOWL: &[Override] = &[
    ("pickup", 65.0),
    ("carrierMarked", 22.0),
    ("sideline", 23.0),
    ("carrierPace", 3.8),
    ("sideways", 2.5),
    ("markCarrier", 13.0),
    ("screen", 6.5),
    ("chase", 5.5),
    ("knockdown", 19.0),
    ("carrierKnockdown", 46.0),
    ("casualtyHit", 78.0),
    ("cageBreak", 25.0),
    ("scorerNearBall", 0.49),
    ("ballLoss", 30.0),
    ("sentOff", 32.0),
    ("lossClock", 1.0),
    ("potionBoost", 0.32),
    ("turnoverRate", 0.3),
    ("lastSetup", 0.45),
    ("point", 30.0),
];

#[must_use]
pub const fn game_type_weights(game_type: MatchType) -> &'static [Override] {
    match game_type {
        MatchType::StreetBowl => STREET_BOWL,
        MatchType::Deathbowl => DEATHBOWL,
        MatchType::Sevens | MatchType::BeachBowl | MatchType::GutterBowl => &[],
    }
}

impl Weights {
    #[must_use]
    pub fn with(mut self, overrides: &[Override]) -> Self {
        for (name, value) in overrides {
            if let Some(weight) = self.weight_mut(name) {
                *weight = *value;
            }
        }
        self
    }
}
