use alloc::{boxed::Box, rc::Rc};
use core::pin::Pin;

use domain::{events::Event, game::Match};

pub type Drawing = Pin<Box<dyn Future<Output = ()>>>;

pub trait Audience {
    fn see(&self, game: Rc<Match>);

    fn hear(&self, event: &Event);

    fn rest(&self);

    fn drawn(&self) -> Drawing;
}
