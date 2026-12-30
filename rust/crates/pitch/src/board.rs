use alloc::rc::Rc;

use domain::{game::Match, state::words::Phase};

use crate::{
    art::Art,
    camera::CameraController,
    freeze::Freeze,
    ground::{Ball, Pitch},
    interaction::Interaction,
    match_camera::{MatchCamera, Scene},
    phases::Phases,
    players::Players,
    show::Show,
};

const fn is_new(game: &Match) -> bool {
    game.turn.number == 0 && matches!(game.phase, Phase::Setup | Phase::SandboxIdle)
}

pub struct Board {
    pub camera: Rc<CameraController>,
    pub freeze: Rc<Freeze>,
}

impl Board {
    #[must_use]
    pub fn build(show: &Show) -> Self {
        let art = Art::new(show);
        let pitch = Pitch::new(show, &art);
        let players = Players::new(show, &art, &pitch);
        let ball = Ball::new(show, &pitch);
        let grounds = pitch.grounds();
        let camera = CameraController::new(show, grounds.clone());
        let interaction = Interaction::new(show, &pitch, &players);
        let freeze = Freeze::new(show);
        Phases::install(show);
        MatchCamera::follow(
            show,
            Scene {
                camera: Rc::clone(&camera),
                grounds,
                players,
                ball,
                interaction,
            },
        );
        if is_new(&show.live()) {
            camera.intro();
        }
        show.playback().start();
        art.announce();
        Self { camera, freeze }
    }
}
