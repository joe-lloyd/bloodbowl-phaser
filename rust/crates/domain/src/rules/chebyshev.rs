use crate::square::Square;

#[must_use]
pub fn chebyshev(a: Square, b: Square) -> i32 {
    a.distance(b)
}
