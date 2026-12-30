use alloc::rc::Rc;

use domain::{game::Match, state::words::Phase};

use crate::{
    art::Art,
    board_input::Table,
    callouts::Callouts,
    camera::CameraController,
    dugouts::Dugouts,
    freeze::Freeze,
    ball::Ball,
    ground::{Pitch, Scenery},
    interaction::Interaction,
    match_camera::{MatchCamera, Scene},
    phases::Phases,
    players::Players,
    show::Show,
    walls::Walls,
};

const fn is_new(game: &Match) -> bool {
    game.turn.number == 0 && matches!(game.phase, Phase::Setup | Phase::SandboxIdle)
}

async fn open(show: Show, scenery: Rc<Scenery>, camera: Rc<CameraController>) {
    Rc::clone(&scenery).painted().await;
    scenery.announce();
    if is_new(&show.live()) {
        camera.intro();
    }
    show.playback().start();
}

pub struct Board {
    pub camera: Rc<CameraController>,
    pub freeze: Rc<Freeze>,
}

impl Board {
    #[must_use]
    pub fn build(show: &Show) -> Self {
        let art = Art::new(show);
        let scenery = Scenery::new(show);
        let pitch = Pitch::new(show);
        let players = Players::new(show, &art, &pitch);
        Dugouts::install(show, &scenery, &players);
        let ball = Ball::new(show, &pitch, &players);
        let grounds = scenery.grounds();
        let camera = CameraController::new(show, grounds.clone());
        let interaction = Interaction::new(show, &pitch, &players);
        let table = Table {
            show: show.clone(),
            scenery: Rc::clone(&scenery),
            pitch,
            players: Rc::clone(&players),
            camera: Rc::clone(&camera),
            interaction: Rc::clone(&interaction),
        };
        table.wire();
        let freeze = Freeze::new(show);
        Walls::install(show, &camera);
        Callouts::install(show, &players, &camera);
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
        show.stage().spawn(open(show.clone(), scenery, Rc::clone(&camera)));
        Self { camera, freeze }
    }
}
