use alloc::vec::Vec;

use super::geometry::Point;

const NOTHING: f64 = 1e-9;

pub(super) type Triangle = [Point; 3];

fn turn([from, corner, to]: Triangle) -> f64 {
    (corner.x - from.x) * (to.y - from.y) - (corner.y - from.y) * (to.x - from.x)
}

fn is_same_spot(one: Point, other: Point) -> bool {
    (one.x - other.x).abs() < NOTHING && (one.y - other.y).abs() < NOTHING
}

fn ring_of(path: &[Point]) -> Vec<Point> {
    let mut ring = path.to_vec();
    ring.dedup_by(|next, kept| is_same_spot(*next, *kept));
    while let (Some(first), Some(last)) = (ring.first(), ring.last())
        && ring.len() > 1
        && is_same_spot(*first, *last)
    {
        ring.pop();
    }
    ring
}

fn corner(ring: &[Point], at: usize) -> Option<Triangle> {
    let before = if at == 0 {
        ring.last()
    } else {
        ring.get(at - 1)
    };
    let after = ring.get(at + 1).or_else(|| ring.first());
    Some([*before?, *ring.get(at)?, *after?])
}

fn direction(ring: &[Point]) -> f64 {
    let first = ring.first().copied().unwrap_or_default();
    let twice_the_area: f64 = ring
        .iter()
        .zip(ring.iter().skip(1))
        .map(|(from, to)| turn([first, *from, *to]))
        .sum();
    if twice_the_area < 0.0 { -1.0 } else { 1.0 }
}

fn has_inside(triangle: Triangle, at: Point, way: f64) -> bool {
    let [one, two, three] = triangle;
    let is_corner = triangle.iter().any(|corner| is_same_spot(*corner, at));
    let edges = [[one, two, at], [two, three, at], [three, one, at]];
    !is_corner && edges.into_iter().all(|edge| turn(edge) * way >= -NOTHING)
}

fn is_ear(ring: &[Point], triangle: Triangle, way: f64) -> bool {
    turn(triangle) * way > NOTHING && !ring.iter().any(|at| has_inside(triangle, *at, way))
}

fn fan(ring: &[Point]) -> impl Iterator<Item = Triangle> + '_ {
    let first = ring.first().copied().unwrap_or_default();
    ring.iter()
        .skip(1)
        .zip(ring.iter().skip(2))
        .map(move |(from, to)| [first, *from, *to])
}

fn is_convex(ring: &[Point], way: f64) -> bool {
    (0..ring.len())
        .filter_map(|at| corner(ring, at))
        .all(|triangle| turn(triangle) * way >= -NOTHING)
}

pub(super) fn triangles(path: &[Point]) -> Vec<Triangle> {
    let mut ring = ring_of(path);
    let way = direction(&ring);
    let mut found = Vec::new();
    while !is_convex(&ring, way) {
        let ear = (0..ring.len()).find_map(|at| {
            let triangle = corner(&ring, at)?;
            is_ear(&ring, triangle, way).then_some((at, triangle))
        });
        let Some((at, triangle)) = ear else {
            break;
        };
        found.push(triangle);
        ring.remove(at);
    }
    found.extend(fan(&ring));
    found
}

#[cfg(test)]
mod tests {
    use alloc::{format, string::String, vec::Vec};

    use super::{Point, triangles, turn};

    fn covered(path: &[(f64, f64)]) -> (usize, String) {
        let path: Vec<Point> = path.iter().copied().map(Point::from).collect();
        let found = triangles(&path);
        let area: f64 = found
            .iter()
            .map(|triangle| turn(*triangle).abs() / 2.0)
            .sum();
        (found.len(), format!("{area:.2}"))
    }

    #[test]
    fn a_shape_is_covered_once_whatever_its_form() {
        let square = [(0.0, 0.0), (4.0, 0.0), (4.0, 4.0), (0.0, 4.0), (0.0, 0.0)];
        let arrow = [(0.0, 0.0), (4.0, 2.0), (0.0, 4.0), (1.0, 2.0)];
        let cross = [
            (1.0, 0.0),
            (2.0, 0.0),
            (2.0, 1.0),
            (3.0, 1.0),
            (3.0, 2.0),
            (2.0, 2.0),
            (2.0, 3.0),
            (1.0, 3.0),
            (1.0, 2.0),
            (0.0, 2.0),
            (0.0, 1.0),
            (1.0, 1.0),
        ];
        assert_eq!(covered(&square), (2, "16.00".into()));
        assert_eq!(covered(&arrow), (2, "6.00".into()));
        assert_eq!(covered(&cross), (10, "5.00".into()));
    }
}
