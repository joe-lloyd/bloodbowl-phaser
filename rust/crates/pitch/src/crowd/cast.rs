use alloc::{format, string::String};

use super::{
    acts::{Act, Fades, Step, Way},
    side::Spot,
};
use crate::ball::Style;

const CHEER: &[u8] = &[0, 3, 6, 9, 12, 15, 18];
const FALL: &[u8] = &[0, 2, 4, 6, 8, 10, 12, 15];
const GET_UP: &[u8] = &[15, 12, 10, 8, 6, 4, 2, 0];
const READY: &[u8] = &[0];
const LYING: &[u8] = &[15];
const AT_BALL: Spot = Spot::new(0.0, 0.0);
const AWAY: Spot = Spot::new(0.3, 2.2);
const RUN_UP: Spot = Spot::new(0.0, 1.3);
const BEHIND_BALL: Spot = Spot::new(0.0, 0.32);

pub(super) struct Fan {
    pub(super) name: &'static str,
    atlas: &'static str,
    pub(super) scale: f64,
    pub(super) grabs: Option<f64>,
    pub(super) fetch: Act,
    pub(super) throws: Act,
    pub(super) releases: f64,
    pub(super) lands: Option<f64>,
    pub(super) style: Style,
}

impl Fan {
    pub(super) fn key(&self) -> String {
        format!("{}:{}", self.atlas, self.name)
    }

    pub(super) fn path(&self) -> String {
        format!("/sprites/{}/{}", self.atlas, self.name)
    }
}

const DWARF: Fan = Fan {
    name: "dwarf",
    atlas: "crowd-throwers",
    scale: 0.58,
    grabs: Some(420.0),
    fetch: Act {
        from: AWAY,
        steps: &[
            Step::run((0.0, Way::In), AT_BALL, 84.0),
            Step::hold((420.0, Way::In), READY),
            Step::run((600.0, Way::Out), RUN_UP, 84.0),
            Step::hold((960.0, Way::In), READY),
        ],
        ends: 1040.0,
        fades: Fades::In,
    },
    throws: Act {
        from: RUN_UP,
        steps: &[
            Step::run((0.0, Way::In), Spot::new(0.0, -0.25), 60.0),
            Step::new(
                (330.0, Way::Target),
                "pass",
                (&[3, 5, 7, 8, 10, 12, 14, 17], 42.0),
            ),
            Step::new((760.0, Way::Front), "cheer", (CHEER, 90.0)).looping(),
            Step::run((1900.0, Way::Out), AWAY, 84.0),
        ],
        ends: 2400.0,
        fades: Fades::Out,
    },
    releases: 456.0,
    lands: None,
    style: Style {
        time: 0.62,
        apex: 0.3,
    },
};

const DARK_ELF: Fan = Fan {
    name: "darkElf",
    atlas: "crowd-throwers",
    scale: 0.54,
    grabs: Some(440.0),
    fetch: Act {
        from: AWAY,
        steps: &[
            Step::run((0.0, Way::In), AT_BALL, 88.0),
            Step::hold((440.0, Way::In), READY),
            Step::hold((600.0, Way::Spin), &[2]),
            Step::hold((1080.0, Way::In), READY),
        ],
        ends: 1140.0,
        fades: Fades::In,
    },
    throws: Act {
        from: AT_BALL,
        steps: &[
            Step::new(
                (0.0, Way::Target),
                "pass",
                (&[0, 2, 3, 5, 5, 7, 8, 10, 12, 14, 17], 52.0),
            ),
            Step::hold((620.0, Way::Out), READY),
            Step::run((1000.0, Way::Out), AWAY, 150.0),
        ],
        ends: 2300.0,
        fades: Fades::Out,
    },
    releases: 312.0,
    lands: None,
    style: Style {
        time: 1.2,
        apex: 1.7,
    },
};

const TROLL: Fan = Fan {
    name: "troll",
    atlas: "crowd-throwers",
    scale: 0.52,
    grabs: Some(640.0),
    fetch: Act {
        from: AWAY,
        steps: &[
            Step::run((0.0, Way::In), AT_BALL, 128.0),
            Step::new(
                (640.0, Way::Front),
                "pass",
                (&[0, 0, 2, 3, 3, 2, 3, 3, 2], 80.0),
            ),
            Step::hold((1360.0, Way::In), READY),
        ],
        ends: 1440.0,
        fades: Fades::In,
    },
    throws: Act {
        from: AT_BALL,
        steps: &[
            Step::new(
                (0.0, Way::In),
                "pass",
                (&[0, 2, 3, 5, 5, 5, 7, 8, 10, 12], 70.0),
            ),
            Step::new((720.0, Way::Front), "fall", (FALL, 48.0)),
            Step::new((2000.0, Way::Front), "fall", (LYING, 1.0)).going(Spot::new(0.0, 1.8)),
        ],
        ends: 2800.0,
        fades: Fades::Out,
    },
    releases: 490.0,
    lands: Some(960.0),
    style: Style {
        time: 1.45,
        apex: 2.2,
    },
};

const HALFLING: Fan = Fan {
    name: "halfling",
    atlas: "crowd-throwers",
    scale: 0.6,
    grabs: Some(420.0),
    fetch: Act {
        from: AWAY,
        steps: &[
            Step::run((0.0, Way::In), AT_BALL, 70.0),
            Step::hold((420.0, Way::In), READY),
            Step::run((580.0, Way::Along), Spot::new(0.45, 0.1), 48.0),
            Step::run((800.0, Way::Back), Spot::new(-0.4, 0.0), 48.0),
            Step::run((1100.0, Way::Along), AT_BALL, 48.0),
            Step::hold((1260.0, Way::In), READY),
        ],
        ends: 1320.0,
        fades: Fades::In,
    },
    throws: Act {
        from: AT_BALL,
        steps: &[
            Step::new((0.0, Way::Target), "pass", (&[0, 2, 3, 5, 5, 7, 8], 50.0)),
            Step::new((340.0, Way::Target), "pass", (&[8, 10, 12], 150.0))
                .going(Spot::new(0.0, -0.6))
                .flipping(34.0),
            Step::new((790.0, Way::In), "fall", (LYING, 1.0)),
            Step::new((1700.0, Way::In), "fall", (GET_UP, 45.0)),
            Step::run((2060.0, Way::Out), AWAY, 70.0),
        ],
        ends: 2700.0,
        fades: Fades::Out,
    },
    releases: 300.0,
    lands: Some(790.0),
    style: Style::PLAIN,
};

pub(super) const GOBLIN: Fan = Fan {
    name: "goblin",
    atlas: "crowd-gang",
    scale: 0.6,
    grabs: None,
    fetch: Act {
        from: AWAY,
        steps: &[
            Step::run((0.0, Way::In), BEHIND_BALL, 90.0),
            Step::new((450.0, Way::In), "cheer", (CHEER, 70.0)).looping(),
            Step::new((940.0, Way::In), "kick", (READY, 1.0)),
        ],
        ends: 1000.0,
        fades: Fades::In,
    },
    throws: Act {
        from: BEHIND_BALL,
        steps: &[
            Step::new(
                (0.0, Way::In),
                "kick",
                (&[0, 1, 1, 1, 2, 3, 4, 5, 5, 5, 6, 7], 48.0),
            ),
            Step::new((600.0, Way::Front), "cheer", (CHEER, 80.0)).looping(),
            Step::run((1700.0, Way::Out), AWAY, 90.0),
        ],
        ends: 2200.0,
        fades: Fades::Out,
    },
    releases: 240.0,
    lands: None,
    style: Style {
        time: 0.95,
        apex: 1.45,
    },
};

pub(super) const FANS: [&Fan; 5] = [&DWARF, &DARK_ELF, &TROLL, &HALFLING, &GOBLIN];

pub(super) fn fan_for(seed: i64, turn: usize) -> &'static Fan {
    let first = usize::try_from(seed.rem_euclid(5)).unwrap_or_default();
    let place = first.wrapping_add(turn) % FANS.len();
    FANS.get(place).copied().unwrap_or(&GOBLIN)
}
