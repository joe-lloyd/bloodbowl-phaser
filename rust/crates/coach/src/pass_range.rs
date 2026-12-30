use domain::{
    rules::{
        pass_range::{PassRange, pass_range as range_of, range_value},
        pitch_squares::ruler_crosses_stall,
    },
    square::Square,
    variants::Format,
};

#[must_use]
pub fn pass_range(format: &Format, from: Square, to: Square) -> Option<PassRange> {
    let range = range_of(range_value(from, to)?);
    let stall = i32::from(ruler_crosses_stall(format, from, to));
    Some(PassRange {
        modifier: range.modifier - stall,
        ..range
    })
}
