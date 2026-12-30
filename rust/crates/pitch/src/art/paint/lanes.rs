use super::ink::Ink;

const LOW: u64 = 0x00ff_00ff_00ff_00ff;
const HALF: u64 = 0x0080_0080_0080_0080;
const HALF_PIXEL: u64 = 0x0020_0020_0020_0020;

pub(super) const fn spread([red, green, blue, alpha]: Ink) -> u64 {
    u64::from_le_bytes([red, 0, green, 0, blue, 0, alpha, 0])
}

pub(super) const fn packed(lanes: u64) -> Ink {
    let [red, _, green, _, blue, _, alpha, _] = lanes.to_le_bytes();
    [red, green, blue, alpha]
}

#[inline]
pub(super) const fn softened(ink: u64, alpha: u64) -> u64 {
    let sum = ink.wrapping_mul(alpha).wrapping_add(HALF);
    (sum.wrapping_add((sum >> 8) & LOW) >> 8) & LOW
}

#[inline]
pub(super) const fn whole_pixel(sum: u64) -> Ink {
    packed((sum.wrapping_add(HALF_PIXEL) >> 6) & LOW)
}
