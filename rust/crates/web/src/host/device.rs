use pitch::show::Device;
use screen::Fit;

const REDUCED_MOTION: &str = "(prefers-reduced-motion: reduce)";
const PHONE: &str =
    "(pointer: coarse) and (max-height: 599px), (pointer: coarse) and (max-width: 599px)";

fn matches(query: &str) -> bool {
    let found = web_sys::window().and_then(|window| window.match_media(query).ok().flatten());
    found.is_some_and(|list| list.matches())
}

pub(super) fn read_device() -> Device {
    Device {
        has_reduced_motion: matches(REDUCED_MOTION),
        is_phone: matches(PHONE),
        pixel_ratio: Fit::ratio(),
    }
}
