use alloc::string::String;

use crate::{
    events::Event,
    game::Match,
    reel::{Beat, Said},
};

pub(crate) const BALL_FLIGHT_MS: u32 = 6_000;

impl Match {
    pub fn beat(&mut self, beat: Beat) {
        self.shoot(Said::Beat(beat));
    }

    pub fn wait(&mut self, ms: u32) {
        self.beat(Beat::Wait(ms));
    }

    pub fn wait_for_dice(&mut self) {
        self.beat(Beat::Dice { at_most: None });
    }

    pub fn wait_for_moments(&mut self) {
        self.beat(Beat::Moments);
    }

    pub fn wait_for_board(&mut self) {
        self.beat(Beat::Board);
    }

    pub fn await_presentation(&mut self, at_most: u32) {
        let id = self.reel.presentation.clone();
        self.beat(Beat::Shown { id, at_most });
    }

    pub(crate) fn show_only(&mut self, event: Event, id: String) {
        self.shoot(Said::Event(event));
        self.beat(Beat::Shown {
            id,
            at_most: BALL_FLIGHT_MS,
        });
    }

    pub fn await_coach(&mut self) {
        let id = self.reel.presentation.clone();
        self.beat(Beat::Coach { id });
    }
}
