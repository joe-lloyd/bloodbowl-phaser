use crate::maths::square_root;

const FOUR_FIFTHS_OF_THE_BIAS: u64 = 0x3326_6666_6666_6666;

pub(super) fn fifth_root(value: f64) -> f64 {
    if value <= 0.0 {
        return 0.0;
    }
    let guess = f64::from_bits(value.to_bits() / 5 + FOUR_FIFTHS_OF_THE_BIAS);
    (0..6).fold(guess, |root, _| {
        let square = root * root;
        (4.0 * root + value / (square * square)) / 5.0
    })
}

pub(super) fn to_the_2_2(value: f64) -> f64 {
    value * value * fifth_root(value)
}

pub(super) fn to_the_1_65(value: f64) -> f64 {
    let root = square_root(value);
    let twentieth = square_root(square_root(fifth_root(value)));
    value * root * twentieth * twentieth * twentieth
}
