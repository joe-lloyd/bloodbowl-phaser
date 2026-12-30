use alloc::{format, string::String};

const FALL: &str = "fall";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Lying {
    from: usize,
    last: usize,
}

impl Lying {
    pub(super) fn among(names: &[String]) -> Option<Self> {
        let falls = names.iter().filter(|name| name.starts_with("fall/s/"));
        let last = falls.count().checked_sub(1)?;
        Some(Self {
            from: last.div_ceil(2),
            last,
        })
    }

    pub(super) fn stand_frame_for(self, name: &str) -> String {
        let mut parts = name.splitn(3, '/');
        let (clip, facing) = (parts.next(), parts.next().unwrap_or("s"));
        let index: Option<usize> = parts.next().and_then(|index| index.parse().ok());
        if clip == Some(FALL) && index.is_some_and(|index| index >= self.from) {
            format!("{FALL}/{facing}/{}", self.last)
        } else {
            format!("idle/{facing}/0")
        }
    }
}

#[cfg(test)]
mod tests {
    use alloc::{format, vec::Vec};

    use super::Lying;

    #[test]
    fn a_fall_lies_down_halfway_and_every_other_clip_stands() {
        let names: Vec<_> = (0..16).map(|index| format!("fall/s/{index}")).collect();
        let lying = Lying::among(&names);
        let shown = ["fall/ne/7", "fall/ne/8", "run/w/12", "idle/s/0"]
            .map(|name| lying.map(|lying| lying.stand_frame_for(name)));
        assert_eq!(
            shown.map(Option::unwrap_or_default),
            ["idle/ne/0", "fall/ne/15", "idle/w/0", "idle/s/0"]
        );
        assert_eq!(Lying::among(&[]), None);
    }
}
