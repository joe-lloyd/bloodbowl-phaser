use alloc::{rc::Rc, string::String, vec::Vec};
use core::mem;

use crate::events::Event;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Beat {
    Wait(u32),
    Skippable(u32),
    Dice { at_most: Option<u32> },
    Moments,
    MomentsOr(u32),
    Board,
    Shown { id: String, at_most: u32 },
    Coach { id: String },
    HoldExits,
    ReleaseExits,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Said {
    Event(Event),
    Beat(Beat),
}

pub struct Shot<Game> {
    pub said: Said,
    pub game: Rc<Game>,
}

pub struct Reel<Game> {
    shots: Vec<Shot<Game>>,
    sent: usize,
    pub(crate) presentation: String,
}

impl<Game> Default for Reel<Game> {
    fn default() -> Self {
        Self {
            shots: Vec::new(),
            sent: 0,
            presentation: String::new(),
        }
    }
}

impl<Game> Clone for Reel<Game> {
    fn clone(&self) -> Self {
        Self::default()
    }
}

impl<Game> Reel<Game> {
    pub(crate) fn add(&mut self, shot: Shot<Game>) {
        self.shots.push(shot);
    }

    pub(crate) const fn forget_sent(&mut self) {
        self.sent = self.shots.len();
    }

    pub(crate) fn take(&mut self) -> Vec<Shot<Game>> {
        let first = mem::take(&mut self.sent).min(self.shots.len());
        let shots = self.shots.split_off(first);
        self.shots.clear();
        shots
    }

    pub(crate) fn last_event(&mut self) -> Option<&mut Event> {
        match &mut self.shots.last_mut()?.said {
            Said::Event(event) => Some(event),
            Said::Beat(_) => None,
        }
    }
}
