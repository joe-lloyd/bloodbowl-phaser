use domain::square::Square;

use super::actor::Hand;
use crate::{iso::pixel_to_grid, maths::hypot, stage::Point};

const REFEREE: f64 = 47.0;
const COACH: [(f64, f64); 3] = [(85.0, 0.0), (90.0, 20.0), (90.0, -20.0)];
const REFEREE_RUN: f64 = 91.0;
const COACH_RUN: f64 = 108.0;
const REACH: f64 = 27.0;
const ROOM: f64 = 40.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Spots {
    pub(super) player: Point,
    pub(super) referee: Point,
    pub(super) coach: Point,
    pub(super) hand: Hand,
}

fn room_at(at: Point, others: &[Point]) -> f64 {
    let gaps = others
        .iter()
        .map(|other| hypot(other.x - at.x, (other.y - at.y) * 2.0));
    gaps.fold(ROOM, f64::min)
}

pub(super) fn aside(at: Point, hand: Hand, (along, down): (f64, f64)) -> Point {
    Point::new(at.x + hand.sign() * along, at.y + down)
}

fn side(player: Point, hand: Hand, others: &[Point]) -> (f64, Spots) {
    let referee = aside(player, hand, (REFEREE, 0.0));
    let places = COACH.map(|place| aside(player, hand, place));
    let roomiest = places.into_iter().fold(places[0], |best, place| {
        if room_at(place, others) > room_at(best, others) {
            place
        } else {
            best
        }
    });
    let spots = Spots {
        player,
        referee,
        coach: roomiest,
        hand,
    };
    (room_at(referee, others) + room_at(roomiest, others), spots)
}

impl Spots {
    pub(super) fn find(player: Point, middle: f64, others: &[Point]) -> Self {
        let near = if player.x < middle {
            Hand::Right
        } else {
            Hand::Left
        };
        let (room, spots) = side(player, near, others);
        let (more, across) = side(player, near.other(), others);
        if more > room { across } else { spots }
    }

    pub(super) fn squares(&self) -> [Square; 3] {
        [self.player, self.referee, self.coach].map(pixel_to_grid)
    }

    pub(super) fn referee_wings(&self) -> Point {
        aside(self.referee, self.hand, (REFEREE_RUN, 12.0))
    }

    pub(super) fn coach_wings(&self) -> Point {
        aside(self.coach, self.hand, (COACH_RUN, 12.0))
    }

    pub(super) fn beside_coach(&self) -> Point {
        aside(self.coach, self.hand, (-REACH, 0.0))
    }

    pub(super) fn beside_player(&self) -> Point {
        aside(self.player, self.hand, (REACH, 1.0))
    }
}
