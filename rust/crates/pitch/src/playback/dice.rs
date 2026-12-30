use alloc::rc::Rc;
use core::cell::{Cell, RefCell};

use domain::events::{DiceInAir, Event};

use super::{
    clock::Clock,
    race::{Winner, race},
};
use crate::tasks::Moment;

const LONGEST_WAIT_MS: f64 = 8000.0;

pub struct DiceWatch {
    clock: Rc<Clock>,
    thrown: Cell<i32>,
    landed_through: Cell<i32>,
    news: RefCell<Moment>,
}

impl DiceWatch {
    pub(super) fn new(clock: Rc<Clock>) -> Self {
        Self {
            clock,
            thrown: Cell::new(0),
            landed_through: Cell::new(0),
            news: RefCell::default(),
        }
    }

    pub(super) fn hear(&self, event: &Event) {
        let Event::DiceInAir(DiceInAir {
            thrown,
            landed_through,
            ..
        }) = event
        else {
            return;
        };
        self.thrown.set(*thrown);
        self.landed_through.set(*landed_through);
        self.news.take().fire();
    }

    #[must_use]
    pub const fn in_air(&self) -> bool {
        self.landed_through.get() < self.thrown.get()
    }

    pub async fn landed(&self) {
        let until = self.thrown.get();
        while self.landed_through.get() < until {
            let news = self.news.borrow().clone();
            if race(news, self.clock.wait(LONGEST_WAIT_MS)).await == Winner::Second {
                return;
            }
        }
    }
}
