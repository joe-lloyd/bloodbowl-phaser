use alloc::vec::Vec;
use core::cell::{Cell, RefCell};

use crate::tasks::Moment;

#[derive(Default)]
pub struct Clock {
    now: Cell<f64>,
    bells: RefCell<Vec<(f64, Moment)>>,
    next_step: RefCell<Moment>,
}

impl Clock {
    #[must_use]
    pub const fn now(&self) -> f64 {
        self.now.get()
    }

    #[must_use]
    pub fn wait(&self, ms: f64) -> Moment {
        let moment = Moment::new();
        let at = self.now.get() + ms;
        self.bells.borrow_mut().push((at, moment.clone()));
        moment
    }

    #[must_use]
    pub fn next_step(&self) -> Moment {
        self.next_step.borrow().clone()
    }

    pub(super) fn step(&self, delta: f64) {
        let now = self.now.get() + delta;
        self.now.set(now);
        let mut due: Vec<(f64, Moment)> = self
            .bells
            .borrow_mut()
            .extract_if(.., |(at, _)| *at <= now)
            .collect();
        due.sort_by(|one, other| one.0.total_cmp(&other.0));
        for (_, moment) in due {
            moment.fire();
        }
        self.next_step.take().fire();
    }

    pub(super) fn is_resting(&self) -> bool {
        let is_wanted = |(_, moment): &(f64, Moment)| moment.is_wanted();
        !self.bells.borrow().iter().any(is_wanted) && !self.next_step.borrow().is_wanted()
    }
}
