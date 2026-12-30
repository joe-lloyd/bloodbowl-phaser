use super::paint::Scale;
use crate::{maths::square_root, show::Device};

const PHONE_TYPICAL_ZOOM: f64 = 0.6;
const PHONE_BUDGET: f64 = 384_000_000.0;
const OTHER_BUDGET: f64 = 768_000_000.0;
const RGBA: f64 = 4.0;
const CELL_SHARE: f64 = 1.3;

#[derive(Clone, Copy, Debug)]
pub(super) struct Load {
    pub(super) density: f64,
    pub(super) pixels: f64,
}

pub(super) fn texture_scale(device: Device, load: Load) -> Scale {
    let zoom = if device.is_phone {
        PHONE_TYPICAL_ZOOM
    } else {
        1.0
    };
    let wanted = device.pixel_ratio * zoom / load.density.max(1.0);
    let budget = if device.is_phone {
        PHONE_BUDGET
    } else {
        OTHER_BUDGET
    };
    let bytes = load.pixels * RGBA * CELL_SHARE;
    let fit = if bytes > 0.0 {
        square_root(budget / bytes)
    } else {
        1.0
    };
    let enough = Scale::STEPS
        .into_iter()
        .find(|step| step.share() >= wanted)
        .unwrap_or(Scale::FULL);
    let most = enough.share().min(fit);
    let [smallest, ..] = Scale::STEPS;
    let mut steps = Scale::STEPS.into_iter().rev();
    let largest = steps.find(|step| step.share() <= most);
    largest.unwrap_or(smallest)
}

#[cfg(test)]
mod tests {
    use super::{Load, texture_scale};
    use crate::show::Device;

    #[test]
    fn art_is_as_small_as_the_screen_and_the_budget_allow() {
        let scale = |pixel_ratio, is_phone, million| {
            let device = Device {
                pixel_ratio,
                is_phone,
                has_reduced_motion: false,
            };
            let load = Load {
                density: 2.0,
                pixels: million * 1e6,
            };
            texture_scale(device, load).eighths()
        };
        assert_eq!(scale(1.0, false, 0.0), 4);
        assert_eq!(scale(1.5, false, 200.0), 6);
        assert_eq!(scale(2.0, false, 200.0), 6);
        assert_eq!(scale(2.0, false, 100.0), 8);
        assert_eq!(scale(2.0, true, 100.0), 5);
        assert_eq!(scale(2.0, true, 400.0), 4);
    }
}
