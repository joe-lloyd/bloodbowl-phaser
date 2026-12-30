mod marker;
mod spots;
mod state;
mod stops;

use alloc::rc::Rc;
use core::cell::Cell;
use domain::{
    events::{Event, PadBoardCommand},
    state::words::Phase,
};

use crate::{
    board_input::Table,
    maths::number_or_zero,
    players::{drop_command, placing_team},
    show::on,
    stage::Point,
};
use marker::Marker;
use state::Spot;
use state::{Held, Pad};
use stops::Heading;

pub(super) fn install(table: &Table) {
    let show = &table.show;
    let pad = Rc::new(Pad {
        table: table.clone(),
        marker: Marker::new(show),
        spot: Cell::default(),
        last: Cell::default(),
        carried: Cell::default(),
        benched: Cell::default(),
    });
    let cursor = Rc::clone(&pad);
    on!(show, Pad, Event::Pad(command) => cursor.handle(command));
    let cursor = Rc::clone(&pad);
    on!(show, Pad, Event::PlayerPlaced(placed) => {
        if cursor.carried.get().is_some_and(|held| held.player == placed.player) {
            cursor.release();
        }
    });
    let cursor = Rc::clone(&pad);
    on!(show, Pad, Event::PlayerRemoved(player) => {
        if cursor.benched.get() == Some(*player) {
            cursor.benched.set(None);
            cursor.follow_to_bench(*player);
        }
    });
    let cursor = Rc::clone(&pad);
    on!(show, Pad, Event::SetupConfirmed(_) => {
        cursor.put_back();
        cursor.last.set(None);
    });
    let cursor = Rc::clone(&pad);
    on!(show, Pad, Event::TurnStarted(turn) => {
        cursor.put_back();
        if cursor.table.show.viewer().coaches(turn.team) {
            cursor.restart();
        }
    });
    on!(show, Pad, Event::ShowSetupControls(_) | Event::GameStateRestored(_) => {
        pad.put_back();
        pad.restart();
    });
}

impl Pad {
    fn restart(&self) {
        if self.spot.get().is_some() {
            self.go(self.start());
        }
    }

    fn handle(&self, command: &PadBoardCommand) {
        use PadBoardCommand as Button;
        let camera = &self.table.camera;
        match command {
            Button::Look(step) => camera.pan_by(Point::new(
                -number_or_zero(&step.x),
                -number_or_zero(&step.y),
            )),
            Button::Zoom(zoom) => {
                let at = self.spot.get().unwrap_or_else(|| self.start()).at();
                camera.zoom_on(at, number_or_zero(&zoom.factor));
            }
            Button::Sleep(_) => self.sleep(),
            Button::Back(_) => self.back(),
            Button::WholePitch(_) => self.whole_pitch(),
            Button::Step(step) => self.point(|spot| {
                self.beside(
                    spot,
                    Heading {
                        x: step.heading.x,
                        y: step.heading.y,
                    },
                )
            }),
            Button::Player(player) => self.point(|spot| self.cycle_player(spot, player.by)),
            Button::Sideline(_) => self.point(|spot| Some(self.sideline(spot))),
            Button::Press(_) => self.press(),
        }
    }

    fn whole_pitch(&self) {
        let camera = &self.table.camera;
        if camera.holds_close() {
            camera.let_go_of_zoom();
            camera.reset(600.0);
        } else {
            self.focus();
        }
    }

    fn point(&self, next: impl FnOnce(Spot) -> Option<Spot>) {
        self.benched.set(None);
        let Some(spot) = self.spot.get() else {
            return self.focus();
        };
        if let Some(to) = next(spot) {
            self.go(to);
        }
    }

    fn focus(&self) {
        self.table.camera.hold_close();
        self.go(self.spot.get().unwrap_or_else(|| self.start()));
    }

    fn go(&self, spot: Spot) {
        let at = spot.at();
        self.spot.set(Some(spot));
        if spot.area().is_none() {
            self.last.set(Some(spot));
        }
        self.marker.show(at);
        if let Some(held) = self.carried.get()
            && let Some(sprite) = self.table.players.on_board(held.player)
        {
            sprite.set_position(at);
        }
        self.table.players.raise_player_at(at);
        self.inspect(spot);
        self.table.camera.track_cursor(at);
    }

    fn inspect(&self, spot: Spot) {
        let game = self.table.show.live();
        if spot.area().is_none() && game.phase != Phase::Setup {
            self.table.interaction.handle_pointer_move(spot.at());
            return;
        }
        self.table.interaction.leave_pitch();
        if let Spot::Crew(_, node, _) = spot
            && let Some(data) = self.table.scenery.crew_info(node)
        {
            self.table.show.tell(&Event::ShowInfo(data.clone()));
            return;
        }
        let event = spot
            .player(&game)
            .map_or(Event::HidePlayerInfo, Event::ShowPlayerInfo);
        self.table.show.tell(&event);
    }

    fn press(&self) {
        let Some(spot) = self.spot.get() else {
            return self.focus();
        };
        if !self.table.show.playback().is_caught_up() {
            return;
        }
        if let Some(held) = self.carried.get() {
            self.put_back();
            self.drop_at(held, spot);
        } else if self.table.show.live().phase == Phase::Setup {
            self.pick_up(spot);
        } else if spot.area().is_none() {
            self.table.interaction.handle_pointer_down(spot.at());
        }
    }

    fn pick_up(&self, spot: Spot) {
        let game = self.table.show.live();
        let Some(player) = spot.player(&game).and_then(|id| game.find(id)) else {
            return;
        };
        if placing_team(&self.table.show) != Some(player.team) {
            return;
        }
        if let Some(sprite) = self.table.players.on_board(player.id) {
            self.carried.set(Some(Held {
                player: player.id,
                from: sprite.position(),
            }));
            sprite.set_raised(true);
            self.marker.set_carrying(true);
        }
    }

    fn put_back(&self) {
        if let Some(held) = self.carried.get()
            && let Some(sprite) = self.table.players.on_board(held.player)
        {
            sprite.set_position(held.from);
        }
        self.release();
    }

    fn release(&self) {
        let Some(held) = self.carried.take() else {
            return;
        };
        if let Some(sprite) = self.table.players.on_board(held.player) {
            sprite.set_raised(false);
        }
        self.marker.set_carrying(false);
        self.table.interaction.leave_chosen();
    }

    fn drop_at(&self, held: Held, spot: Spot) {
        let square = match spot {
            Spot::Square(s) => Some(s),
            Spot::Bench(..) => None,
            Spot::Crew(..) => return,
        };
        let show = &self.table.show;
        if let Some(command) = drop_command(show, held.player, square) {
            self.benched.set(square.is_none().then_some(held.player));
            show.command(&command);
        }
    }

    fn back(&self) {
        if self.carried.get().is_some() {
            self.put_back();
        } else if self.table.show.live().phase != Phase::Setup {
            self.table.interaction.pad_back();
        }
    }

    fn sleep(&self) {
        self.benched.set(None);
        self.put_back();
        self.table.camera.let_go_of_zoom();
        if self.spot.take().is_some() {
            self.marker.hide();
            self.table.interaction.leave_pitch();
            self.table.show.tell(&Event::HidePlayerInfo);
        }
    }
}

#[cfg(test)]
mod tests;
