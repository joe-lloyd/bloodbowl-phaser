use crate::{square::Square, variants::Format};

#[must_use]
pub fn clamp_to_pitch(format: &Format, square: Square) -> Square {
    Square {
        x: square.x.min(format.layout.cols.saturating_sub(1)).max(0),
        y: square.y.min(format.layout.rows.saturating_sub(1)).max(0),
    }
}
