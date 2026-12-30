use crate::{
    square::Square,
    variants::{Area, Format, Span},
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

fn axis_window(start: i8, end: i8, span: Span) -> Option<Window> {
    if span.min > span.max {
        return None;
    }
    let start = f64::from(start);
    let delta = f64::from(end) - start;
    let low = f64::from(span.min) - 0.5 - start;
    let high = f64::from(span.max) + 0.5 - start;
    if delta.abs() < 0.5 {
        return (low < 0.0 && high > 0.0).then_some(EVERYWHERE);
    }
    let (one, other) = (low / delta, high / delta);
    Some(Window {
        enter: one.min(other),
        leave: one.max(other),
    })
}

fn path_enters(from: Square, to: Square, area: Area) -> bool {
    let across = axis_window(from.x, to.x, area.columns);
    let along = axis_window(from.y, to.y, area.rows);
    across.zip(along).is_some_and(|(across, along)| {
        across.enter.max(along.enter).max(0.0) < across.leave.min(along.leave).min(1.0)
    })
}

#[must_use]
pub fn path_crosses_off_pitch(format: &Format, from: Square, to: Square) -> bool {
    format
        .layout
        .off_pitch
        .iter()
        .any(|&area| path_enters(from, to, area))
}

#[cfg(test)]
mod tests {
    use super::{Area, Span, Square, axis_window, path_enters};

    fn by_square(from: Square, to: Square, area: Area) -> bool {
        (area.columns.min..=area.columns.max).any(|x| {
            (area.rows.min..=area.rows.max).any(|y| {
                path_enters(
                    from,
                    to,
                    Area {
                        columns: Span::new(x, x),
                        rows: Span::new(y, y),
                    },
                )
            })
        })
    }

    #[test]
    fn rectangles_agree_with_their_individual_squares_in_both_directions() {
        let area = Area {
            columns: Span::new(-1, 2),
            rows: Span::new(1, 3),
        };
        let points = || (-4..=4).flat_map(|x| (-4..=4).map(move |y| Square::new(x, y)));
        for from in points() {
            for to in points() {
                assert_eq!(path_enters(from, to, area), by_square(from, to, area));
            }
        }
        let corner = Area {
            columns: Span::new(0, 0),
            rows: Span::new(1, 1),
        };
        assert!(!path_enters(Square::new(0, 0), Square::new(1, 1), corner));
        assert!(path_enters(Square::new(0, -1), Square::new(0, 2), corner));
    }

    #[test]
    fn a_pass_can_enter_either_edge_of_a_span() {
        for span in [
            Span::new(i8::MIN, i8::MAX),
            Span::new(0, 23),
            Span::new(31, 31),
            Span::new(3, 2),
        ] {
            for target in i8::MIN..=i8::MAX {
                assert_eq!(
                    axis_window(target, target, span).is_some(),
                    span.holds(target)
                );
            }
        }
    }
}
