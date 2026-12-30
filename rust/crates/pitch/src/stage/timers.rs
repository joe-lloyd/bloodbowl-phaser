use alloc::{boxed::Box, vec::Vec};
use core::mem;

use super::playing::Playing;
use crate::tasks::Moment;

pub(super) type Ring = Box<dyn FnMut()>;

const SHORTEST_BEAT: f64 = 1.0;

pub(super) enum Bell {
    Silent,
    Moment(Moment),
    Once(Box<dyn FnOnce()>),
    Every(Ring),
}

pub(super) struct Timer {
    delay: f64,
    elapsed: f64,
    bell: Bell,
    playing: Playing,
}

pub(super) enum Chime {
    Nobody,
    Quiet,
    Once(Bell, Playing),
    Every(Ring, u32, Playing),
}

#[derive(Default)]
pub(super) struct Timers {
    active: Vec<Timer>,
    waiting: Vec<Timer>,
    next_step: Moment,
}

impl Timers {
    pub(super) fn add(&mut self, delay: f64, bell: Bell) -> Playing {
        let playing = Playing::default();
        self.waiting.push(Timer {
            delay: match bell {
                Bell::Silent | Bell::Moment(_) | Bell::Once(_) => delay,
                Bell::Every(_) => delay.max(SHORTEST_BEAT),
            },
            elapsed: 0.0,
            bell,
            playing: playing.clone(),
        });
        playing
    }

    pub(super) fn next_step(&self) -> Moment {
        self.next_step.clone()
    }

    pub(super) fn take_next_step(&mut self) -> Moment {
        mem::take(&mut self.next_step)
    }

    pub(super) fn is_resting(&self) -> bool {
        self.active.is_empty() && self.waiting.is_empty() && !self.next_step.is_wanted()
    }

    pub(super) fn admit(&mut self) {
        self.active.append(&mut self.waiting);
    }

    pub(super) fn stop_all(&self) {
        for timer in self.active.iter().chain(&self.waiting) {
            timer.playing.stop();
        }
    }

    pub(super) fn take_ended(&mut self) -> Vec<Timer> {
        let mut ended: Vec<Timer> = self
            .active
            .extract_if(.., |timer| !timer.playing.is_running())
            .collect();
        ended.extend(
            self.waiting
                .extract_if(.., |timer| !timer.playing.is_running()),
        );
        ended
    }

    pub(super) fn ring(&mut self, index: usize, delta: f64) -> Chime {
        let Some(timer) = self.active.get_mut(index) else {
            return Chime::Nobody;
        };
        if !timer.playing.is_running() {
            return Chime::Quiet;
        }
        timer.elapsed += delta;
        if timer.elapsed < timer.delay {
            return Chime::Quiet;
        }
        match mem::replace(&mut timer.bell, Bell::Silent) {
            Bell::Every(ring) => {
                let mut count = 0;
                while timer.elapsed >= timer.delay {
                    timer.elapsed -= timer.delay;
                    count += 1;
                }
                Chime::Every(ring, count, timer.playing.clone())
            }
            bell @ (Bell::Silent | Bell::Moment(_) | Bell::Once(_)) => {
                Chime::Once(bell, timer.playing.clone())
            }
        }
    }

    pub(super) fn give_back(&mut self, index: usize, ring: Ring) {
        if let Some(timer) = self.active.get_mut(index) {
            timer.bell = Bell::Every(ring);
        }
    }
}
