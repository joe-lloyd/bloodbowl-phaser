use alloc::{boxed::Box, vec::Vec};
use core::cell::RefCell;

const STAGGER_MS: f64 = 180.0;

type Departure = Box<dyn FnOnce(f64)>;

#[derive(Default)]
pub(super) struct Exits(RefCell<Option<Vec<Departure>>>);

impl Exits {
    pub(super) fn hold(&self) {
        *self.0.borrow_mut() = Some(Vec::new());
    }

    pub(super) fn release(&self) {
        let departures = self.0.take().unwrap_or_default();
        let mut delay = 0.0;
        for depart in departures {
            depart(delay);
            delay += STAGGER_MS;
        }
    }

    pub(super) fn depart(&self, depart: Departure) {
        let at_once = match self.0.borrow_mut().as_mut() {
            Some(held) => {
                held.push(depart);
                None
            }
            None => Some(depart),
        };
        if let Some(depart) = at_once {
            depart(0.0);
        }
    }
}
