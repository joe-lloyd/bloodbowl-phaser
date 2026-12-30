use alloc::rc::Rc;
use core::{
    pin::Pin,
    task::{Context, Poll},
};

use crate::tasks::{Signal, Stopped};

#[derive(Clone, Default)]
pub struct Playing(Rc<Signal<Result<(), Stopped>>>);

impl Playing {
    pub fn stop(&self) {
        self.0.give(Err(Stopped));
    }

    #[must_use]
    pub fn is_running(&self) -> bool {
        self.0.value().is_none()
    }

    pub(super) fn finish(&self) {
        self.0.give(Ok(()));
    }
}

impl Future for Playing {
    type Output = Result<(), Stopped>;

    fn poll(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<Self::Output> {
        self.0.wait(context.waker())
    }
}
