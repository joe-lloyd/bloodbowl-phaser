use crate::maths::{floor, narrow};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Paint {
    pub color: u32,
    pub alpha: f64,
}

impl Paint {
    #[must_use]
    pub const fn new(color: u32, alpha: f64) -> Self {
        Self { color, alpha }
    }

    #[must_use]
    pub const fn solid(color: u32) -> Self {
        Self { color, alpha: 1.0 }
    }

    pub(super) fn premultiplied(self, alpha: f64) -> [f32; 4] {
        let [_, red, green, blue] = self.color.to_be_bytes();
        let share = floor((self.alpha * alpha).clamp(0.0, 1.0) * 255.0) / 255.0;
        let dimmed = |part: u8| narrow(f64::from(part) / 255.0 * share);
        [dimmed(red), dimmed(green), dimmed(blue), narrow(share)]
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Stroke {
    pub width: f64,
    pub paint: Paint,
}

impl Stroke {
    #[must_use]
    pub const fn new(width: f64, color: u32, alpha: f64) -> Self {
        Self {
            width,
            paint: Paint { color, alpha },
        }
    }
}
