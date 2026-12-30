use alloc::rc::Rc;

use crate::{
    art::Art,
    camera::Camera,
    freeze::Freeze,
    ground::{Ball, Pitch},
    interaction::Interaction,
    phases::Phases,
    players::Players,
    show::Show,
};

pub struct Board {
    pub freeze: Rc<Freeze>,
}

impl Board {
    #[must_use]
    pub fn build(show: &Show) -> Self {
        let art = Art::new(show);
        let pitch = Pitch::new(show, &art);
        let players = Players::new(show, &pitch);
        Ball::install(show, &pitch);
        Camera::install(show, &pitch);
        Interaction::install(show, &pitch, &players);
        let freeze = Freeze::new(show);
        Phases::install(show);
        show.playback().start();
        art.announce();
        Self { freeze }
    }
}
