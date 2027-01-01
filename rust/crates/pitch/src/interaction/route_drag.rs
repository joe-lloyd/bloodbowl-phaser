use domain::state::words::Action;

use super::{controller::Interaction, state::PLANNED_MOVE};
use crate::{camera::Answer, iso::pixel_to_grid, stage::Point};

impl Interaction {
    pub fn start_route_drag(&self, at: Point) -> Answer {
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
        if self.undeclared.get().is_none() && self.defers_gates(owner, Action::Move) {
            self.undeclared.set(Some(PLANNED_MOVE));
        }
        Answer::Taken
    }

    pub fn drag_route_to(&self, at: Point) {
        let square = pixel_to_grid(at);
        if self.is_on_grid(square, 0) {
            self.drag_route(square);
        }
    }
}
