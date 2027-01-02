const PULLS_UP_AT: f64 = 0.45;
const STANDS_AT: f64 = 0.8;

pub(crate) const SETTLE_MS: f64 = 280.0;
pub(crate) const DIVE_MS: f64 = 110.0;
pub(crate) const DIVING_POSE: u32 = 1;
pub(crate) const LEANING_POSE: u32 = 0;

pub(crate) fn height_left(share: f64) -> f64 {
    1.0 - share * share
}

pub(crate) fn rising_pose(share: f64) -> Option<u32> {
    if share < PULLS_UP_AT {
        Some(DIVING_POSE)
    } else if share < STANDS_AT {
        Some(LEANING_POSE)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::{height_left, rising_pose};

    #[test]
    fn he_falls_faster_near_the_grass_and_stands_up_out_of_the_dive() {
        assert!(height_left(0.0) > 0.99);
        assert!((height_left(0.5) - 0.75).abs() < 1e-9);
        assert!(height_left(1.0).abs() < 1e-9);
        assert_eq!([0.0, 0.5, 0.9].map(rising_pose), [Some(1), Some(0), None]);
    }
}
