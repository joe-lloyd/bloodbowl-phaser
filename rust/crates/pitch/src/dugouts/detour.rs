use alloc::{collections::BTreeMap, vec::Vec};
use core::f64::consts::SQRT_2;

use domain::{
    square::Square,
    variants::{Barricade, Layout},
};

use crate::{
    maths::{floor, hypot, whole},
    stage::Point,
};

const CLEARANCE: f64 = 0.3;
const SAMPLE: f64 = 0.05;

type Leg = (Point, Point);

struct Search {
    terrain: &'static Layout,
    costs: BTreeMap<Square, f64>,
    previous: BTreeMap<Square, Square>,
    open: Vec<Square>,
}

fn is_blocked(terrain: &Layout, square: Square) -> bool {
    terrain.obstacle_at(square).is_some()
}

fn crosses(barricade: &Barricade, (from, to): Leg) -> bool {
    let line = f64::from(barricade.after_column) + 1.0;
    if (from.x - line) * (to.x - line) > 0.0 || (to.x - from.x).abs() <= 0.0 {
        return false;
    }
    let y = from.y + (to.y - from.y) * (line - from.x) / (to.x - from.x);
    let (top, bottom) = (barricade.rows.min, barricade.rows.max);
    y > f64::from(top) - CLEARANCE && y < f64::from(bottom) + 1.0 + CLEARANCE
}

fn crosses_barricade(terrain: &Layout, leg: Leg) -> bool {
    let mut barricades = terrain.barricades.iter();
    barricades.any(|barricade| crosses(barricade, leg))
}

fn is_point_clear(terrain: &Layout, at: Point) -> bool {
    let sides = [-CLEARANCE, CLEARANCE];
    let mut corners = sides
        .into_iter()
        .flat_map(|dx| sides.map(|dy| Point::new(at.x + dx, at.y + dy)));
    corners.all(|corner| !is_blocked(terrain, square_at(corner)))
}

fn square_at(at: Point) -> Square {
    Square::of(whole(floor(at.x)), whole(floor(at.y)))
}

pub(super) fn is_segment_clear(terrain: &Layout, (from, to): Leg) -> bool {
    if crosses_barricade(terrain, (from, to)) {
        return false;
    }
    let length = hypot(to.x - from.x, to.y - from.y);
    let steps = whole(-floor(-length / SAMPLE)).max(1);
    (0..=steps).all(|step| {
        let share = f64::from(step) / f64::from(steps);
        let at = Point::new(
            from.x + (to.x - from.x) * share,
            from.y + (to.y - from.y) * share,
        );
        is_point_clear(terrain, at)
    })
}

fn centre(square: Square) -> Point {
    Point::new(f64::from(square.x) + 0.5, f64::from(square.y) + 0.5)
}

fn is_inside(terrain: &Layout, square: Square) -> bool {
    (0..terrain.cols).contains(&square.x) && (0..terrain.rows).contains(&square.y)
}

fn can_step(terrain: &Layout, from: Square, to: Square) -> bool {
    if !is_inside(terrain, to) || is_blocked(terrain, to) {
        return false;
    }
    let corners = [Square::new(to.x, from.y), Square::new(from.x, to.y)];
    corners.into_iter().all(|corner| {
        let crosses = |leg| crosses_barricade(terrain, leg);
        !is_blocked(terrain, corner)
            && !crosses((centre(from), centre(corner)))
            && !crosses((centre(corner), centre(to)))
    })
}

impl Search {
    fn cost(&self, square: Square) -> f64 {
        self.costs.get(&square).copied().unwrap_or(0.0)
    }

    fn relax(&mut self, square: Square) {
        let here = self.cost(square);
        for next in square.around() {
            let is_diagonal = next.x != square.x && next.y != square.y;
            let total = here + if is_diagonal { SQRT_2 } else { 1.0 };
            let known = self.costs.get(&next).copied();
            let is_better = known.is_none_or(|known| total < known);
            if is_better && can_step(self.terrain, square, next) {
                self.costs.insert(next, total);
                self.previous.insert(next, square);
                self.open.push(next);
            }
        }
    }

    fn walk_back(&self, goal: Square) -> Vec<Square> {
        let mut path = Vec::from([goal]);
        let mut at = goal;
        while let Some(before) = self.previous.get(&at) {
            path.push(*before);
            at = *before;
        }
        path.reverse();
        path
    }

    fn run(mut self, goal: Square) -> Option<Vec<Square>> {
        while !self.open.is_empty() {
            let square = self.open.remove(0);
            if square == goal {
                return Some(self.walk_back(goal));
            }
            self.relax(square);
            let mut open = core::mem::take(&mut self.open);
            open.sort_by(|one, other| self.cost(*one).total_cmp(&self.cost(*other)));
            self.open = open;
        }
        None
    }
}

fn pull_string(terrain: &Layout, points: &[Point]) -> Vec<Point> {
    let mut kept = Vec::new();
    let mut rest = points;
    while let [anchor, ahead @ ..] = rest {
        let is_seen = |to: &Point| is_segment_clear(terrain, (*anchor, *to));
        let reach = ahead.iter().rposition(is_seen).unwrap_or(0);
        kept.extend(ahead.get(reach));
        rest = ahead.get(reach..).unwrap_or_default();
    }
    kept
}

fn nearest_square(terrain: &Layout, at: Point) -> Square {
    let Square { x, y } = square_at(at);
    Square::new(
        x.clamp(0, terrain.cols.saturating_sub(1)),
        y.clamp(0, terrain.rows.saturating_sub(1)),
    )
}

pub(super) fn detour(terrain: &'static Layout, (from, to): Leg) -> Option<Vec<Point>> {
    let start = nearest_square(terrain, from);
    let search = Search {
        terrain,
        costs: BTreeMap::from([(start, 0.0)]),
        previous: BTreeMap::new(),
        open: Vec::from([start]),
    };
    let squares = search.run(nearest_square(terrain, to))?;
    let between = squares.len().saturating_sub(2);
    let middle = squares.iter().skip(1).take(between);
    let points: Vec<Point> = [from]
        .into_iter()
        .chain(middle.map(|square| centre(*square)))
        .chain([to])
        .collect();
    Some(pull_string(terrain, &points))
}

#[cfg(test)]
mod tests {
    use alloc::{format, string::String, vec::Vec};

    use domain::{state::words::Venue, variants::Format};

    use super::{detour, is_segment_clear};
    use crate::stage::Point;

    #[test]
    fn a_walk_goes_round_what_stands_in_the_way() {
        let terrain = Format::of(None, Some(Venue::GutterStreet)).layout;
        let obstacle = terrain.obstacles[0].area;
        let (x, y) = (
            f64::from(obstacle.columns.min) + 0.5,
            f64::from(obstacle.rows.min) + 0.5,
        );
        let ends = (Point::new(x - 2.0, y), Point::new(x + 2.0, y));
        assert!(!is_segment_clear(terrain, ends));
        let around = detour(terrain, ends).unwrap();
        let told: Vec<String> = around
            .iter()
            .map(|at| format!("{:.1} {:.1}", at.x - x, at.y - y))
            .collect();
        assert!(told.len() > 1, "{told:?}");
        assert_eq!(told.last().unwrap(), "2.0 0.0");
        let from = [ends.0].into_iter().chain(around.iter().copied());
        assert!(
            from.zip(around.iter())
                .all(|(from, to)| is_segment_clear(terrain, (from, *to)))
        );
    }
}
