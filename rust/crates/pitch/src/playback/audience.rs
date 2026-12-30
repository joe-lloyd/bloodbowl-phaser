use alloc::{boxed::Box, rc::Rc};
use core::pin::Pin;

use domain::{events::Event, game::Match};

pub type Drawing = Pin<Box<dyn Future<Output = ()>>>;

pub(crate) fn when_finished(pending: Option<impl Future<Output = ()> + 'static>) -> Drawing {
    Box::pin(async move {
        if let Some(task) = pending {
            task.await;
        }
    })
}

pub trait Audience {
    fn see(&self, game: Rc<Match>);

    fn hear(&self, event: &Event);

    fn rest(&self);

    fn drawn(&self) -> Drawing;
}
