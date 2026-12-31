use alloc::{format, rc::Rc, string::String, vec::Vec};

use domain::{
    events::{BallKicked, Event, PassAttempted, PlayerMoved},
    square::Square,
    state::words::Status,
};

use super::Ball;
use crate::rig::{Art2d, Rig, player};

struct Game {
    rig: Rig,
    ball: Rc<Ball>,
}

impl Game {
    fn with_ball_at(square: (i8, i8)) -> Self {
        let rig = Rig::new(&[(0, (5, 3)), (1, (12, 3))], Art2d::Whole);
        rig.change(|game| game.balls[0].at = Some(Square::new(square.0, square.1)));
        let ball = Ball::new(&rig.show, &rig.pitch, &rig.players);
        Self { rig, ball }
    }

    fn watch(&self, (steps, tick): (usize, f64)) -> Vec<String> {
        self.rig.watch((steps, tick), || {
            let sprite = self.ball.sprite().unwrap();
            let at = sprite.shown_at();
            format!("{:.1} {:.1}", at.x, at.y)
        })
    }
}

fn run() -> Event {
    Event::PlayerMoved(PlayerMoved {
        player: player(0),
        from: Square::new(5, 3),
        to: Square::new(6, 3),
        path: Some(Vec::from([Square::new(6, 3)])),
        follow_up: None,
        awaits_follow_up: None,
        pushed: None,
        ball_from: None,
        ball_path: None,
        thrown: None,
        jumped: None,
        dodge: None,
        spill: None,
        presentation_id: None,
    })
}

#[test]
fn a_carried_ball_sits_in_the_hand_and_runs_along() {
    let game = Game::with_ball_at((5, 3));
    game.rig
        .change(|game| game.balls[0].at = Some(Square::new(6, 3)));
    game.rig.put(0, ((6, 3), Status::Active));
    game.rig.show.tell(&run());
    assert_eq!(
        game.watch((6, 50.0)),
        [
            "111.0 192.7",
            "123.4 198.9",
            "135.7 205.1",
            "148.1 211.3",
            "148.5 221.8",
            "148.5 221.8",
        ]
    );
}

#[test]
fn a_pass_leaves_the_hand_flies_in_an_arc_and_is_reported_when_it_lands() {
    let game = Game::with_ball_at((5, 3));
    game.rig
        .change(|game| game.balls[0].at = Some(Square::new(9, 3)));
    game.rig.told();
    let (from, to) = (Square::new(5, 3), Square::new(9, 3));
    game.rig.show.tell(&Event::PassAttempted(PassAttempted {
        presentation_id: Some("pass".into()),
        progress: None,
        player: player(0),
        from,
        to,
        pass_type: "Quick Pass".into(),
        accurate: true,
        final_position: Square::new(10, 3),
        scatter_path: None,
    }));
    let flight = game.watch((11, 85.0));
    assert_eq!(
        [0, 1, 5, 10].map(|step| flight[step].as_str()),
        ["99.0 197.1", "123.7 180.5", "222.7 183.2", "346.5 342.5"]
    );
    let told = game.rig.told();
    let heard = |words: &str| told.iter().filter(|told| *told == words).count();
    assert_eq!([heard("cue throw"), heard("shown pass")], [1, 1]);
}

#[test]
fn a_scorer_gives_up_the_ball_when_the_pitch_is_cleared_and_the_next_kick_shows_it() {
    let game = Game::with_ball_at((5, 3));
    let scorer = game.rig.players.sprite(player(0)).unwrap();
    game.rig.show.tell(&run());
    game.watch((40, 50.0));
    assert!(scorer.is_marked_as_carrier());

    game.rig.change(|game| game.balls[0].at = None);
    game.rig.show.tell(&Event::RefreshBoard);
    game.rig.show.step(50.0);
    assert!(!scorer.is_marked_as_carrier());
    assert!(game.ball.pose().is_none());

    game.rig.show.tell(&Event::BallKicked(BallKicked {
        player: player(1),
        target_x: 6,
        target_y: 4,
        direction: 1,
        distance: 1,
        final_x: 7,
        final_y: 4,
        is_touchback: false,
    }));
    game.rig.show.step(50.0);
    assert!(game.ball.pose().is_some());
}
