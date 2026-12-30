use alloc::boxed::Box;
use core::pin::Pin;

use domain::ids::PlayerId;

use crate::{figures::Facing, stage::Point};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TakeOff {
    pub at: Point,
    pub lying: Option<Facing>,
}

pub type Leaving = Pin<Box<dyn Future<Output = Option<TakeOff>>>>;

pub trait Dugouts {
    fn refresh(&self);

    fn arrive_from(&self, player: PlayerId, leaving: Leaving);
}
