use alloc::{borrow::ToOwned as _, collections::VecDeque, string::String};
use core::cell::RefCell;

use domain::events::Event;

use crate::tasks::Moment;

const REMEMBERED: usize = 32;

#[derive(Default)]
pub(super) struct Gate {
    acknowledged: RefCell<VecDeque<String>>,
    news: RefCell<Moment>,
}

impl Gate {
    pub(super) fn hear(&self, event: &Event) {
        let Event::PresentationAcknowledged(shown) = event else {
            return;
        };
        let mut acknowledged = self.acknowledged.borrow_mut();
        acknowledged.push_back(shown.id.clone());
        if acknowledged.len() > REMEMBERED {
            acknowledged.pop_front();
        }
        drop(acknowledged);
        self.news.take().fire();
    }

    fn take(&self, id: &str) -> bool {
        let mut acknowledged = self.acknowledged.borrow_mut();
        let place = acknowledged.iter().position(|known| known == id);
        place.and_then(|place| acknowledged.remove(place)).is_some()
    }

    pub(super) async fn shown(&self, id: &str) {
        let id = id.to_owned();
        while !self.take(&id) {
            let news = self.news.borrow().clone();
            news.await;
        }
    }
}
