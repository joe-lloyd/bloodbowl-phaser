use alloc::rc::Rc;
use core::cell::RefCell;

use domain::events::Event;

use crate::{
    show::{Show, on},
    tasks::Moment,
};

const FOLLOW_UP: &str = "follow-up";

#[derive(Default)]
pub(super) struct FollowUpAnswer(RefCell<Moment>);

impl FollowUpAnswer {
    pub(super) fn new(show: &Show) -> Rc<Self> {
        let answer = Rc::<Self>::default();
        let this = Rc::clone(&answer);
        on!(show, Handlers, Event::DecisionResolved(resolved) => {
            if resolved.kind == FOLLOW_UP {
                this.0.take().fire();
            }
        });
        let this = Rc::clone(&answer);
        on!(show, Handlers, Event::GameStateRestored(_) => this.0.take().fire());
        answer
    }

    pub(super) fn plays_after(&self, awaits_follow_up: Option<bool>) -> Option<Moment> {
        (awaits_follow_up == Some(true)).then(|| self.0.borrow().clone())
    }
}
