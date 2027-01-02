use alloc::rc::Rc;

use domain::{game::Match, state::words::Phase};

use crate::{
    art::Art,
    ball::Ball,
    board_input::Table,
    callouts::Callouts,
    camera::CameraController,
    crowd,
    dugouts::Dugouts,
    freeze::Freeze,
    ground::{Pitch, Scenery},
    interaction::Interaction,
    match_camera::{MatchCamera, Scene},
    phases::Phases,
    players::Players,
    referee::Referee,
    show::Show,
    walls::Walls,
};

const fn is_new(game: &Match) -> bool {
    game.turn.number == 0 && matches!(game.phase, Phase::Setup | Phase::SandboxIdle)
}

fn install_bystanders(
    (players, ball): (&Rc<Players>, &Rc<Ball>),
    (camera, scenery): (&Rc<CameraController>, &Rc<Scenery>),
) {
    crowd::install(players, ball, camera);
    Referee::install(players, (camera, scenery));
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
    pub pitch: Rc<Pitch>,
    pub freeze: Rc<Freeze>,
    pub players: Rc<Players>,
    pub ball: Rc<Ball>,
}

impl Board {
    #[must_use]
    pub fn build(show: &Show) -> Self {
        let scenery = Scenery::new(show);
        let pitch = Pitch::new(show);
        let players = Players::new(show, &Art::new(show), &pitch);
        Dugouts::install(show, &scenery, &players);
        let ball = Ball::new(show, &pitch, &players);
        let grounds = scenery.grounds();
        let camera = CameraController::new(show, grounds.clone());
        let interaction = Interaction::new(show, &pitch, &players);
        let table = Table {
            show: show.clone(),
            scenery: Rc::clone(&scenery),
            pitch: Rc::clone(&pitch),
            players: Rc::clone(&players),
            camera: Rc::clone(&camera),
            interaction: Rc::clone(&interaction),
        };
        crate::opponent::listen(&table);
        crate::pad::install(&table);
        table.wire();
        let freeze = Freeze::new(show);
        Walls::install(show, &camera);
        install_bystanders((&players, &ball), (&camera, &scenery));
        Callouts::install(show, &players, &camera);
        Phases::install(show);
        MatchCamera::follow(
            show,
            Scene {
                camera: Rc::clone(&camera),
                grounds,
                players: Rc::clone(&players),
                ball: Rc::clone(&ball),
                interaction,
            },
        );
        show.stage()
            .spawn(open(show.clone(), scenery, Rc::clone(&camera)));
        Self {
            camera,
            pitch,
            freeze,
            players,
            ball,
        }
    }
}
