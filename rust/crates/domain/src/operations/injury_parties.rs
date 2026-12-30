use alloc::vec::Vec;

use crate::ids::PlayerId;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InjuryParties {
    pub player: PlayerId,
    pub caused_by: Option<PlayerId>,
}

impl InjuryParties {
    #[must_use]
    pub fn participants(self) -> Vec<PlayerId> {
        self.caused_by.into_iter().chain([self.player]).collect()
    }
}
