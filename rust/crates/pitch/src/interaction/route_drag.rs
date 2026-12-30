use alloc::rc::Rc;

use domain::state::words::Action;

use super::{controller::Interaction, state::PLANNED_MOVE};
use crate::{camera::Answer, iso::pixel_to_grid, stage::Point};

impl Interaction {
    pub fn start_route_drag(self: &Rc<Self>, at: Point) -> Answer {
        if !self.show.playback().is_caught_up() {
            return Answer::Declined;
        }
        let Some(owner) = self.route_owner_at(pixel_to_grid(at)) else {
            return Answer::Declined;
        };
        if self.selected.get() != Some(owner) {
            self.select_player(owner);
        }
        if self.selected.get() != Some(owner) {
            return Answer::Declined;
        }
        if self.undeclared.get().is_some() || self.pending_gates(owner, Action::Move).is_empty() {
            return Answer::Taken;
        }
        if self.defers_gates(owner, Action::Move) {
            self.undeclared.set(Some(PLANNED_MOVE));
            return Answer::Taken;
        }
        let this = Rc::clone(self);
        self.spawn(async move {
            if this.passes_gates(owner, Action::Move).await {
                this.declare_move_if_none(owner, None);
            }
        });
        Answer::Declined
    }

    pub fn drag_route_to(&self, at: Point) {
        let square = pixel_to_grid(at);
        if self.is_on_grid(square, 0) {
            self.drag_route(square);
        }
    }
}
