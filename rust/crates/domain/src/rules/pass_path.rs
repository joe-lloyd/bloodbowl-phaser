use crate::{
    square::Square,
    variants::{Format, Span},
};

#[derive(Clone, Copy)]
struct Window {
    enter: f64,
    leave: f64,
}

const EVERYWHERE: Window = Window {
    enter: f64::NEG_INFINITY,
    leave: f64::INFINITY,
};

fn axis_window(start: i8, end: i8, centre: i8) -> Option<Window> {
    let start = f64::from(start);
    let delta = f64::from(end) - start;
    let low = f64::from(centre) - 0.5 - start;
    let high = f64::from(centre) + 0.5 - start;
    if delta.abs() < 0.5 {
        return (low < 0.0 && high > 0.0).then_some(EVERYWHERE);
    }
    let (one, other) = (low / delta, high / delta);
    Some(Window {
        enter: one.min(other),
        leave: one.max(other),
    })
}

fn path_enters(from: Square, to: Square, square: Square) -> bool {
    let across = axis_window(from.x, to.x, square.x);
    let along = axis_window(from.y, to.y, square.y);
    across.zip(along).is_some_and(|(across, along)| {
        across.enter.max(along.enter).max(0.0) < across.leave.min(along.leave).min(1.0)
    })
}

fn is_any_in(span: Span, does_hold: impl FnMut(i8) -> bool) -> bool {
    (span.min..=span.max).any(does_hold)
}

#[must_use]
pub fn path_crosses_off_pitch(format: &Format, from: Square, to: Square) -> bool {
    let is_entered = |x, y| path_enters(from, to, Square::new(x, y));
    format
        .layout
        .off_pitch
        .iter()
        .any(|area| is_any_in(area.columns, |x| is_any_in(area.rows, |y| is_entered(x, y))))
}

#[cfg(test)]
mod tests {
    use super::{Span, is_any_in};

    #[test]
    fn a_pass_can_enter_either_edge_of_a_span() {
        for span in [
            Span::new(i8::MIN, i8::MAX),
            Span::new(0, 23),
            Span::new(31, 31),
            Span::new(3, 2),
        ] {
            for target in i8::MIN..=i8::MAX {
                assert_eq!(is_any_in(span, |n| n == target), span.holds(target));
            }
        }
    }
}
