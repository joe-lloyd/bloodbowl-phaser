use alloc::rc::Rc;

use super::{bomb::listen_to_bombs, flights::Flights, keeper::Ball};
use crate::{ground::Pitch, players::Players, show::Show};

impl Ball {
    #[must_use]
    pub fn new(show: &Show, pitch: &Rc<Pitch>, players: &Rc<Players>) -> Rc<Self> {
        let ball = Self::gather(show, pitch, players);
        ball.reconcile();
        Flights::install(&ball);
        listen_to_bombs(&ball);
        let this = Rc::clone(&ball);
        show.each_frame(move |_| this.tick());
        let this = Rc::clone(&ball);
        show.draws(move || this.arrived());
        ball
    }
}
