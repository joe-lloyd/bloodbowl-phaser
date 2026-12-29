macro_rules! features {
    ($count:literal: $($field:ident),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, Default, PartialEq)]
        pub struct Features { $(pub $field: f64),+ }

        impl Features {
            #[must_use]
            pub const fn values(&self) -> [f64; $count] {
                [$(self.$field),+]
            }
        }
    };
}

features! {
    44:
    half2, turns, lead, ours, ours_turns, ours_to_goal, ours_marks, ours_corners, ours_in_reach, theirs,
    theirs_turns, theirs_to_goal, theirs_markers, theirs_in_reach, loose, loose_nearer, standing_ours,
    standing_theirs, out_ours, out_theirs, rerolls_ours, rerolls_theirs, leader_gap, centre, ours_at_end,
    ours_in_reach_at_end, ours_to_goal_at_end, gone_ours, gone_theirs, drive_over, ball_to_goal, ours_hit,
    ours_reachers, ours_can_make, ours_dodge, ours_near, ours_ahead, theirs_goalside, theirs_prone,
    loose_ours, loose_they_score, loose_we_score, loose_closer, mean_gap,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct EvaluationWeights {
    pub bias: f64,
    pub features: Features,
}

const NOTHING: Features = Features {
    half2: 0.0,
    turns: 0.0,
    lead: 0.0,
    ours: 0.0,
    ours_turns: 0.0,
    ours_to_goal: 0.0,
    ours_marks: 0.0,
    ours_corners: 0.0,
    ours_in_reach: 0.0,
    theirs: 0.0,
    theirs_turns: 0.0,
    theirs_to_goal: 0.0,
    theirs_markers: 0.0,
    theirs_in_reach: 0.0,
    loose: 0.0,
    loose_nearer: 0.0,
    standing_ours: 0.0,
    standing_theirs: 0.0,
    out_ours: 0.0,
    out_theirs: 0.0,
    rerolls_ours: 0.0,
    rerolls_theirs: 0.0,
    leader_gap: 0.0,
    centre: 0.0,
    ours_at_end: 0.0,
    ours_in_reach_at_end: 0.0,
    ours_to_goal_at_end: 0.0,
    gone_ours: 0.0,
    gone_theirs: 0.0,
    drive_over: 0.0,
    ball_to_goal: 0.0,
    ours_hit: 0.0,
    ours_reachers: 0.0,
    ours_can_make: 0.0,
    ours_dodge: 0.0,
    ours_near: 0.0,
    ours_ahead: 0.0,
    theirs_goalside: 0.0,
    theirs_prone: 0.0,
    loose_ours: 0.0,
    loose_they_score: 0.0,
    loose_we_score: 0.0,
    loose_closer: 0.0,
    mean_gap: 0.0,
};

pub const EVALUATION_WEIGHTS: EvaluationWeights = EvaluationWeights {
    bias: 0.1554,
    features: Features {
        half2: 0.003_402,
        turns: 0.06986,
        lead: 0.06292,
        ours: 0.6395,
        ours_turns: -0.1724,
        ours_to_goal: -0.6238,
        ours_marks: -0.07169,
        ours_corners: -0.02106,
        ours_in_reach: 0.3461,
        theirs: -0.292,
        theirs_turns: -0.01488,
        theirs_to_goal: 0.3846,
        theirs_markers: 0.07929,
        theirs_in_reach: -0.247,
        loose: 0.04239,
        loose_nearer: -0.06342,
        standing_ours: 0.03358,
        standing_theirs: -0.05246,
        out_ours: -0.05786,
        out_theirs: 0.05041,
        rerolls_ours: 0.02915,
        rerolls_theirs: -0.03483,
        ..NOTHING
    },
};

pub const HAND_OVER_WEIGHTS: EvaluationWeights = EvaluationWeights {
    bias: 0.2669,
    features: Features {
        lead: -0.05684,
        ours: 0.2725,
        ours_to_goal: -0.000_555_7,
        ours_marks: -0.02416,
        ours_corners: 0.03501,
        ours_in_reach: 0.05298,
        theirs: -0.4116,
        theirs_to_goal: 0.08901,
        theirs_markers: 0.06326,
        theirs_in_reach: -0.1201,
        loose: 0.009_486,
        loose_nearer: 0.03235,
        standing_ours: 0.0267,
        standing_theirs: -0.04639,
        out_ours: -0.0145,
        out_theirs: -0.003_394,
        rerolls_ours: 0.07743,
        rerolls_theirs: 0.05778,
        ours_at_end: -0.2861,
        ours_in_reach_at_end: -0.04086,
        ours_to_goal_at_end: 0.3162,
        gone_ours: -0.08396,
        gone_theirs: 0.07017,
        drive_over: -0.2181,
        ball_to_goal: -0.8241,
        ours_hit: -0.2069,
        ours_reachers: -0.04683,
        ours_can_make: 0.1178,
        ours_dodge: 0.05863,
        ours_near: 0.0174,
        ours_ahead: -0.01723,
        theirs_goalside: 0.04106,
        theirs_prone: -0.04251,
        loose_ours: 0.04544,
        loose_they_score: -0.0957,
        loose_we_score: 0.05696,
        loose_closer: 0.1124,
        ..NOTHING
    },
};

pub const HAND_OVER_RESTART: f64 = 0.3441;

pub const DEATHBOWL_HAND_OVER_WEIGHTS: EvaluationWeights = EvaluationWeights {
    bias: 0.0,
    features: Features {
        lead: -0.7909,
        ours: 0.1044,
        ours_to_goal: -0.2631,
        ours_marks: -0.006_673,
        ours_corners: 0.0102,
        ours_in_reach: 0.0512,
        theirs: -0.01185,
        theirs_to_goal: -0.05139,
        theirs_markers: 0.001_266,
        theirs_in_reach: -0.07501,
        loose: -0.05961,
        loose_nearer: 0.01989,
        standing_ours: 0.03007,
        standing_theirs: -0.03728,
        out_ours: -0.01982,
        out_theirs: 0.02556,
        rerolls_ours: 0.03992,
        leader_gap: 0.001_807,
        centre: -0.01035,
        ours_at_end: -0.12,
        ours_in_reach_at_end: -0.0852,
        ours_to_goal_at_end: 0.2066,
        gone_ours: -0.0505,
        gone_theirs: -0.02659,
        ball_to_goal: -0.3215,
        ours_hit: 0.06713,
        ours_reachers: -0.0363,
        ours_can_make: 0.09269,
        ours_dodge: 0.06567,
        ours_near: -0.007_328,
        ours_ahead: 0.001_226,
        loose_ours: 0.0102,
        loose_we_score: 0.03583,
        loose_closer: 0.003_459,
        mean_gap: 0.7597,
        ..NOTHING
    },
};

impl EvaluationWeights {
    #[must_use]
    pub fn weigh(&self, features: &Features, start: f64) -> f64 {
        let pairs = self.features.values().into_iter().zip(features.values());
        pairs.fold(start, |value, (weight, feature)| value + weight * feature)
    }
}
