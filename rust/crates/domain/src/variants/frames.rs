use crate::square::Square;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Span {
    pub min: i8,
    pub max: i8,
}

impl Span {
    #[must_use]
    pub const fn new(min: i8, max: i8) -> Self {
        Self { min, max }
    }

    #[must_use]
    pub const fn holds(self, value: i8) -> bool {
        value >= self.min && value <= self.max
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Heading {
    Right,
    Left,
    Down,
    Up,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Arm {
    pub length: i8,
    pub width: i8,
    pub offset: i8,
    pub scrimmage: i8,
    pub setup_across: Span,
    pub centre: Span,
    pub wide: [Span; 2],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Frame {
    pub heading: Heading,
    pub arm: Arm,
}

#[derive(Clone, Copy)]
struct Local {
    along: i8,
    across: i8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Spot {
    pub back: i32,
    pub lane: i32,
    pub is_touchline: bool,
}

impl Frame {
    const fn runs_along_x(self) -> bool {
        matches!(self.heading, Heading::Right | Heading::Left)
    }

    const fn forward(self, value: i8) -> i8 {
        match self.heading {
            Heading::Left | Heading::Up => self.arm.length.saturating_sub(1).saturating_sub(value),
            Heading::Right | Heading::Down => value,
        }
    }

    const fn local(self, square: Square) -> Local {
        let (along, across) = if self.runs_along_x() {
            (square.x, square.y)
        } else {
            (square.y, square.x)
        };
        Local {
            along: self.forward(along),
            across: across.saturating_sub(self.arm.offset),
        }
    }

    #[must_use]
    pub const fn square_at(self, along: i8, across: i8) -> Square {
        let along = self.forward(along);
        let across = across.saturating_add(self.arm.offset);
        if self.runs_along_x() {
            Square::new(along, across)
        } else {
            Square::new(across, along)
        }
    }

    const fn in_arm(self, local: Local) -> bool {
        local.along >= 0
            && local.along < self.arm.length
            && local.across >= 0
            && local.across < self.arm.width
    }

    #[must_use]
    pub const fn along(self, square: Square) -> i8 {
        self.local(square).along
    }

    #[must_use]
    pub const fn scores_at(self, square: Square) -> bool {
        let local = self.local(square);
        self.in_arm(local) && local.along == self.arm.length.saturating_sub(1)
    }

    #[must_use]
    pub const fn on_scrimmage(self, square: Square) -> bool {
        let local = self.local(square);
        local.along == self.arm.scrimmage && self.arm.setup_across.holds(local.across)
    }

    #[must_use]
    pub const fn in_own_half(self, square: Square) -> bool {
        self.local(square).along <= self.arm.scrimmage
    }

    #[must_use]
    pub const fn in_setup_section(self, square: Square) -> bool {
        let local = self.local(square);
        self.in_arm(local)
            && local.along <= self.arm.scrimmage
            && self.arm.setup_across.holds(local.across)
    }

    #[must_use]
    pub const fn in_centre_strip(self, square: Square) -> bool {
        let local = self.local(square);
        self.in_arm(local) && self.arm.centre.holds(local.across)
    }

    #[must_use]
    pub const fn no_mans_land(self) -> Option<Span> {
        let span = Span::new(
            self.arm.scrimmage.saturating_add(1),
            self.arm
                .length
                .saturating_sub(2)
                .saturating_sub(self.arm.scrimmage),
        );
        if span.min <= span.max {
            Some(span)
        } else {
            None
        }
    }

    #[must_use]
    pub fn in_no_mans_land(self, square: Square) -> bool {
        let local = self.local(square);
        self.in_arm(local)
            && self
                .no_mans_land()
                .is_some_and(|span| span.holds(local.along))
    }

    #[must_use]
    pub fn wide_zone_of(self, square: Square) -> Option<usize> {
        let local = self.local(square);
        if !self.in_arm(local) {
            return None;
        }
        self.arm
            .wide
            .iter()
            .position(|zone| zone.holds(local.across))
    }

    #[must_use]
    pub fn block_of(self, along: Span, across: Span) -> (Square, Square) {
        let a = self.square_at(along.min, across.min);
        let b = self.square_at(along.max, across.max);
        (
            Square::new(a.x.min(b.x), a.y.min(b.y)),
            Square::new(a.x.max(b.x), a.y.max(b.y)),
        )
    }

    #[must_use]
    pub fn spot_of(self, square: Square) -> Spot {
        let local = self.local(square);
        Spot {
            back: i32::from(self.arm.scrimmage) - i32::from(local.along),
            lane: i32::from(local.across) - i32::from(self.arm.width / 2),
            is_touchline: local.across == 0 || local.across == self.arm.width.saturating_sub(1),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Arm, Frame, Heading, Span};
    use crate::square::Square;

    fn frame(length: i8, width: i8, scrimmage: i8) -> Frame {
        Frame {
            heading: Heading::Right,
            arm: Arm {
                length,
                width,
                offset: 0,
                scrimmage,
                setup_across: Span::new(0, width - 1),
                centre: Span::new(0, width - 1),
                wide: [Span::new(0, 0), Span::new(width - 1, width - 1)],
            },
        }
    }

    #[test]
    fn scoring_arm_includes_last_square_but_excludes_both_arm_edges() {
        let frame = frame(5, 4, 2);

        assert!(frame.scores_at(Square::new(4, 3)));
        assert!(!frame.scores_at(Square::new(5, 3)));
        assert!(!frame.in_centre_strip(Square::new(5, 2)));
        assert!(!frame.scores_at(Square::new(4, 4)));
    }

    #[test]
    fn scrimmage_square_is_in_own_half() {
        let frame = frame(8, 4, 3);

        assert!(frame.in_own_half(frame.square_at(3, 1)));
        assert!(!frame.in_own_half(frame.square_at(4, 1)));
    }

    #[test]
    fn no_mans_land_keeps_a_one_square_span() {
        let frame = frame(5, 3, 1);

        assert_eq!(frame.no_mans_land(), Some(Span::new(2, 2)));
        assert!(frame.in_no_mans_land(frame.square_at(2, 1)));
        assert!(!frame.in_no_mans_land(frame.square_at(1, 1)));
        assert!(!frame.in_no_mans_land(frame.square_at(3, 1)));
    }
}
