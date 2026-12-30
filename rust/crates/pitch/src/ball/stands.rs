use alloc::rc::Rc;
use core::cell::RefCell;

use super::sprite::{BallSprite, Style};
use crate::{stage::Point, tasks::Moment};

pub(super) type Slot = RefCell<Option<Rc<BallSprite>>>;

pub(crate) trait Thrower {
    fn throw_to(self: Rc<Self>, to: Point) -> Moment;

    fn style(&self) -> Style;
}

#[derive(Default)]
pub(super) struct Stands {
    pub(super) ball: Slot,
    pub(super) thrower: RefCell<Option<Rc<dyn Thrower>>>,
}
