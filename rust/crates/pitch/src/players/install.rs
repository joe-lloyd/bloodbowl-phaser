use alloc::rc::Rc;

use super::{
    actions::Actions,
    board_events::{listen_to_board, listen_to_turns},
    placement::Placement,
    squad::Players,
};
use crate::{art::Art, ground::Pitch, show::Show};

impl Players {
    #[must_use]
    pub fn new(show: &Show, art: &Rc<Art>, pitch: &Rc<Pitch>) -> Rc<Self> {
        let players = Self::gather(show, art, pitch);
        players.reconcile_board();
        listen_to_board(&players);
        listen_to_turns(&players);
        Placement::install(&players);
        Actions::install(&players);
        let this = Rc::clone(&players);
        show.draws(move || this.drawn());
        players
    }
}
