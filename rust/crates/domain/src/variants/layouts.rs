use super::frames::{Arm, Frame, Heading, Span};
use crate::{square::Square, state::words::Venue};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Surface {
    Grass,
    Cobbles,
    Sand,
    Sewer,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ObstacleKind {
    MarketStall,
    SewerPit,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Area {
    pub columns: Span,
    pub rows: Span,
}

impl Area {
    const fn new(columns: Span, rows: Span) -> Self {
        Self { columns, rows }
    }

    const fn holds(self, square: Square) -> bool {
        self.columns.holds(square.x) && self.rows.holds(square.y)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Obstacle {
    pub kind: ObstacleKind,
    pub area: Area,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Barricade {
    pub after_column: i8,
    pub rows: Span,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Layout {
    pub venue: Venue,
    pub label: &'static str,
    pub cols: i8,
    pub rows: i8,
    pub surface: Surface,
    pub frames: &'static [Frame],
    pub off_pitch: &'static [Area],
    pub has_walled_sidelines: bool,
    pub obstacles: &'static [Obstacle],
    pub barricades: &'static [Barricade],
    pub trapdoors: &'static [Square],
}

const fn pair(arm: Arm) -> [Frame; 2] {
    [
        Frame {
            heading: Heading::Right,
            arm,
        },
        Frame {
            heading: Heading::Left,
            arm,
        },
    ]
}

const fn whole_width(length: i8, width: i8, scrimmage: i8) -> Arm {
    Arm {
        length,
        width,
        offset: 0,
        scrimmage,
        setup_across: Span::new(0, width.saturating_sub(1)),
        centre: Span::new(2, width.saturating_sub(3)),
        wide: [
            Span::new(0, 1),
            Span::new(width.saturating_sub(2), width.saturating_sub(1)),
        ],
    }
}

const GUTTER_ARM: Arm = Arm {
    centre: Span::new(4, 10),
    wide: [Span::new(0, 3), Span::new(11, 14)],
    ..whole_width(26, 15, 12)
};

const PLUS_ARM: Arm = Arm {
    length: 21,
    width: 11,
    offset: 5,
    scrimmage: 6,
    setup_across: Span::new(2, 8),
    centre: Span::new(2, 8),
    wide: [Span::new(0, 1), Span::new(9, 10)],
};

static STADIUM_FRAMES: [Frame; 2] = pair(whole_width(20, 11, 6));
static STREET_FRAMES: [Frame; 2] = pair(whole_width(26, 7, 12));
static BEACH_FRAMES: [Frame; 2] = pair(whole_width(20, 9, 6));
static GUTTER_FRAMES: [Frame; 2] = pair(GUTTER_ARM);
static PLUS_FRAMES: [Frame; 4] = [
    Frame {
        heading: Heading::Down,
        arm: PLUS_ARM,
    },
    Frame {
        heading: Heading::Left,
        arm: PLUS_ARM,
    },
    Frame {
        heading: Heading::Up,
        arm: PLUS_ARM,
    },
    Frame {
        heading: Heading::Right,
        arm: PLUS_ARM,
    },
];

const fn blocks(kind: ObstacleKind) -> [Obstacle; 4] {
    let near = Span::new(4, 9);
    let far = Span::new(16, 21);
    let top = Span::new(2, 5);
    let bottom = Span::new(9, 12);
    [
        Obstacle {
            kind,
            area: Area::new(near, top),
        },
        Obstacle {
            kind,
            area: Area::new(near, bottom),
        },
        Obstacle {
            kind,
            area: Area::new(far, top),
        },
        Obstacle {
            kind,
            area: Area::new(far, bottom),
        },
    ]
}

static STALLS: [Obstacle; 4] = blocks(ObstacleKind::MarketStall);
static PITS: [Obstacle; 4] = blocks(ObstacleKind::SewerPit);
static GUTTER_BARRICADES: [Barricade; 4] = [
    Barricade {
        after_column: 11,
        rows: Span::new(0, 2),
    },
    Barricade {
        after_column: 10,
        rows: Span::new(6, 8),
    },
    Barricade {
        after_column: 14,
        rows: Span::new(6, 8),
    },
    Barricade {
        after_column: 13,
        rows: Span::new(12, 14),
    },
];
static CORNERS: [Area; 4] = [
    Area::new(Span::new(0, 4), Span::new(0, 4)),
    Area::new(Span::new(16, 20), Span::new(0, 4)),
    Area::new(Span::new(0, 4), Span::new(16, 20)),
    Area::new(Span::new(16, 20), Span::new(16, 20)),
];
static TRAPDOORS: [Square; 2] = [Square::new(5, 1), Square::new(14, 9)];

const PLAIN: Layout = Layout {
    venue: Venue::Stadium,
    label: "Sevens stadium",
    cols: 20,
    rows: 11,
    surface: Surface::Grass,
    frames: &STADIUM_FRAMES,
    off_pitch: &[],
    has_walled_sidelines: false,
    obstacles: &[],
    barricades: &[],
    trapdoors: &[],
};
const GUTTER: Layout = Layout {
    cols: 26,
    rows: 15,
    frames: &GUTTER_FRAMES,
    has_walled_sidelines: true,
    barricades: &GUTTER_BARRICADES,
    ..PLAIN
};

static STADIUM: Layout = Layout {
    trapdoors: &TRAPDOORS,
    ..PLAIN
};
static STREET: Layout = Layout {
    venue: Venue::Street,
    label: "Cobbled street",
    cols: 26,
    rows: 7,
    surface: Surface::Cobbles,
    frames: &STREET_FRAMES,
    has_walled_sidelines: true,
    ..PLAIN
};
static BEACH: Layout = Layout {
    venue: Venue::Beach,
    label: "Beach",
    rows: 9,
    surface: Surface::Sand,
    frames: &BEACH_FRAMES,
    ..PLAIN
};
static GUTTER_STREET: Layout = Layout {
    venue: Venue::GutterStreet,
    label: "Gutter Bowl street",
    surface: Surface::Cobbles,
    obstacles: &STALLS,
    ..GUTTER
};
static GUTTER_SEWER: Layout = Layout {
    venue: Venue::GutterSewer,
    label: "Gutter Bowl sewer",
    surface: Surface::Sewer,
    obstacles: &PITS,
    ..GUTTER
};
static DEATHBOWL: Layout = Layout {
    venue: Venue::Deathbowl,
    label: "Deathbowl arena",
    cols: 21,
    rows: 21,
    frames: &PLUS_FRAMES,
    off_pitch: &CORNERS,
    ..PLAIN
};

pub(super) const fn layout_of(venue: Venue) -> &'static Layout {
    match venue {
        Venue::Stadium => &STADIUM,
        Venue::Street => &STREET,
        Venue::Beach => &BEACH,
        Venue::GutterStreet => &GUTTER_STREET,
        Venue::GutterSewer => &GUTTER_SEWER,
        Venue::Deathbowl => &DEATHBOWL,
    }
}

impl Layout {
    #[must_use]
    pub fn obstacle_at(&self, square: Square) -> Option<ObstacleKind> {
        self.obstacles
            .iter()
            .find(|obstacle| obstacle.area.holds(square))
            .map(|obstacle| obstacle.kind)
    }

    #[must_use]
    pub fn is_inside(&self, square: Square) -> bool {
        square.x >= 0
            && square.y >= 0
            && square.x < self.cols
            && square.y < self.rows
            && !self.off_pitch.iter().any(|area| area.holds(square))
    }

    #[must_use]
    pub fn is_playable(&self, square: Square) -> bool {
        self.is_inside(square) && self.obstacle_at(square).is_none()
    }

    #[must_use]
    pub fn is_trapdoor(&self, square: Square) -> bool {
        self.trapdoors.contains(&square)
    }

    pub fn squares(&self) -> impl Iterator<Item = Square> {
        let (cols, rows) = (self.cols, self.rows);
        (0..rows).flat_map(move |y| (0..cols).map(move |x| Square::new(x, y)))
    }
}
