use alloc::{rc::Rc, vec::Vec};
use core::{cell::RefCell, f64::consts::TAU};

use domain::{
    events::{Event, PlayerPushedIntoCrowd},
    square::Square,
};

use crate::{
    camera::CameraController,
    iso::{UP_PER_METRE, grid_point_to_pixel},
    maths::{cos, sin},
    show::{Show, on},
    stage::{Ease, Prop, Size, Tween},
};

const PUFFS: u8 = 7;
const PLAYER_DEPTH: f64 = 100.0;
const FLASH: u32 = 0x00ff_f1c8;
const DUST: u32 = 0x00d8_c8a8;
const SHAKE_MS: f64 = 160.0;
const SHAKE: f64 = 0.004;
const FOLLOW_UP: &str = "follow-up";

pub struct Walls {
    show: Show,
    camera: Rc<CameraController>,
    awaiting_follow_up: RefCell<Vec<Square>>,
}

impl Walls {
    pub fn install(show: &Show, camera: &Rc<CameraController>) {
        if !show.live().format.layout.has_walled_sidelines {
            return;
        }
        let walls = Rc::new(Self {
            show: show.clone(),
            camera: Rc::clone(camera),
            awaiting_follow_up: RefCell::default(),
        });
        let this = Rc::clone(&walls);
        on!(show, Walls, Event::BallThrownIn(thrown) => this.throw_in(thrown.from));
        let this = Rc::clone(&walls);
        on!(show, Walls, Event::DecisionResolved(answer) => {
            if answer.kind == FOLLOW_UP {
                this.release();
            }
        });
        let this = Rc::clone(&walls);
        on!(show, Walls, Event::GameStateRestored(_) => this.release());
        let this = walls;
        on!(show, Walls, Event::PlayerPushedIntoCrowd(push) => this.push(push));
    }

    fn release(&self) {
        for square in self.awaiting_follow_up.take() {
            self.hit(square);
        }
    }

    fn push(&self, push: &PlayerPushedIntoCrowd) {
        if push.awaits_follow_up == Some(true) {
            self.awaiting_follow_up.borrow_mut().push(push.exit_square);
        } else {
            self.hit(push.exit_square);
        }
    }

    fn throw_in(&self, last_square: Square) {
        let rows = self.show.live().format.layout.rows;
        if last_square.y == 0 {
            self.hit(Square::new(last_square.x, -1));
        } else if last_square.y == rows.saturating_sub(1) {
            self.hit(Square::new(last_square.x, rows));
        }
    }

    fn hit(&self, square: Square) {
        let rows = self.show.live().format.layout.rows;
        let wall = if square.y < 0 {
            0.0
        } else if square.y >= rows {
            f64::from(rows)
        } else {
            return;
        };
        self.play(f64::from(square.x) + 0.5, wall);
    }

    fn play(&self, x: f64, wall: f64) {
        let stage = self.show.stage();
        let at = grid_point_to_pixel(x, wall);
        let (y, depth) = (at.y + UP_PER_METRE * 0.8, PLAYER_DEPTH + at.y + 1.0);
        let flash = stage.ellipse(stage.world(), Size::new(46.0, 22.0));
        stage.set_fill_style(flash, FLASH, 0.95);
        stage.set_position(flash, at.x, y);
        stage.set_depth(flash, depth);
        let fade = Tween::of(flash).to(Prop::Alpha, 0.0).to(Prop::Scale, 1.8);
        stage.tween(fade.duration(420.0).then_destroy());
        if self.show.device().has_reduced_motion {
            return;
        }
        for index in 0..PUFFS {
            let angle = f64::from(index) / f64::from(PUFFS) * TAU;
            let puff = stage.circle(stage.world(), 9.0);
            stage.set_fill_style(puff, DUST, 0.9);
            stage.set_position(puff, at.x, y);
            stage.set_depth(puff, depth);
            let drift = Tween::of(puff)
                .to(Prop::X, at.x + cos(angle) * 34.0)
                .to(Prop::Y, y + sin(angle) * 14.0 - 10.0)
                .to(Prop::Alpha, 0.0)
                .to(Prop::Scale, 2.2);
            stage.tween(drift.duration(700.0).ease(Ease::QuadOut).then_destroy());
        }
        self.camera.shake(SHAKE_MS, SHAKE);
    }
}
