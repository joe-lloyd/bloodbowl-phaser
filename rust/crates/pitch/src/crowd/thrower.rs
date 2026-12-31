use alloc::{rc::Rc, string::String};
use core::cell::{Cell, RefCell};

use domain::events::{Event, PitchCue};

use super::{acts::Act, cast::Fan, gang::draw, hands::hand_of, side::Side};
use crate::{
    ball::{BallSprite, Style, Thrower},
    camera::CameraController,
    figures::{Facing, facing_for_step},
    iso::grid_point_to_pixel,
    maths::{cos, sin},
    players::PLAYER_DEPTH,
    show::Show,
    stage::{Node, Playing, Point, TextureId, Tween},
    tasks::{Moment, Stopped},
};

const WAIST: f64 = 22.0;

pub(super) struct Entrance {
    pub(super) show: Show,
    pub(super) camera: Rc<CameraController>,
    pub(super) fan: &'static Fan,
    pub(super) texture: TextureId,
    pub(super) side: Side,
    pub(super) ball: Rc<BallSprite>,
}

pub(super) struct FanThrower {
    came: Entrance,
    spot: Point,
    actor: Node,
    figure: Node,
    frame: RefCell<String>,
    target: Cell<Facing>,
    acts: Cell<u32>,
    has_ball: Cell<bool>,
}

impl FanThrower {
    pub(super) fn new(came: Entrance) -> Rc<Self> {
        let (actor, figure) = draw(came.show.stage(), came.texture, came.fan.scale);
        Rc::new(Self {
            spot: came.ball.position(),
            actor,
            figure,
            frame: RefCell::default(),
            target: Cell::new(Facing::S),
            acts: Cell::default(),
            has_ball: Cell::new(false),
            came,
        })
    }

    pub(super) async fn fetch(self: Rc<Self>) -> Result<(), Stopped> {
        let ended = self.play(&self.came.fan.fetch);
        let turn = self.acts.get();
        if let Some(grabs) = self.came.fan.grabs {
            self.came.show.stage().wait(grabs).await;
            self.pick_up(turn).await;
        }
        ended.await
    }

    async fn pick_up(&self, turn: u32) {
        let Some(hand) = self.hand().filter(|_| self.acts.get() == turn) else {
            return;
        };
        let at = self.came.show.stage().position(self.actor);
        self.came.ball.hop_to_hand(at, hand).await;
        self.has_ball.set(self.acts.get() == turn);
    }

    fn hand(&self) -> Option<Point> {
        let fan = self.came.fan;
        let hand = hand_of(fan.name, &self.frame.borrow())?;
        Some(Point::new(hand.x * fan.scale, hand.y * fan.scale))
    }

    fn play(self: &Rc<Self>, act: &'static Act) -> Playing {
        let turn = self.acts.get() + 1;
        self.acts.set(turn);
        self.show_pose(act, 0.0);
        let this = Rc::clone(self);
        let count = Tween::count(0.0, act.ends).duration(act.ends);
        self.came
            .show
            .stage()
            .tween(count.on_update(move |elapsed| {
                if this.acts.get() == turn {
                    this.show_pose(act, elapsed);
                }
            }))
    }

    fn show_pose(&self, act: &Act, elapsed: f64) {
        let Some(pose) = act.pose(elapsed, (self.came.side, self.target.get())) else {
            return;
        };
        let stage = self.came.show.stage();
        let step = grid_point_to_pixel(pose.offset.x, pose.offset.y);
        let at = Point::new(self.spot.x + step.x, self.spot.y + step.y);
        let turn = match self.target.get() {
            Facing::W | Facing::Nw | Facing::Sw => -pose.turn,
            Facing::S | Facing::Se | Facing::E | Facing::Ne | Facing::N => pose.turn,
        };
        stage.set_frame(self.figure, &pose.frame);
        stage.set_rotation(self.figure, turn);
        let sway = Point::new(-sin(turn) * WAIST, (cos(turn) - 1.0) * WAIST - pose.lift);
        stage.set_position(self.figure, sway.x, sway.y);
        stage.set_position(self.actor, at.x, at.y);
        stage.set_alpha(self.actor, pose.alpha);
        stage.set_depth(self.actor, PLAYER_DEPTH + at.y);
        self.frame.replace(pose.frame);
        if self.has_ball.get()
            && let Some(hand) = self.hand()
        {
            self.came.ball.hold(at, hand);
        }
    }

    fn thud(&self) {
        self.came.show.tell(&Event::PitchCue(PitchCue::Land));
        self.came.camera.shake(120.0, 0.003);
    }

    async fn let_go(self: Rc<Self>, released: Moment) {
        let stage = self.came.show.stage();
        let fan = self.came.fan;
        let landed = fan.lands.map(|lands| stage.wait(lands));
        stage.wait(fan.releases).await;
        self.has_ball.set(false);
        self.came.show.tell(&Event::PitchCue(PitchCue::Throw));
        released.fire();
        if let Some(landed) = landed {
            landed.await;
            self.thud();
        }
    }
}

impl Thrower for FanThrower {
    fn throw_to(self: Rc<Self>, to: Point) -> Moment {
        let stage = self.came.show.stage();
        let from = stage.position(self.actor);
        if let Some(facing) = facing_for_step(from, to) {
            self.target.set(facing);
        }
        let (ended, released) = (self.play(&self.came.fan.throws), Moment::new());
        stage.spawn(Rc::clone(&self).let_go(released.clone()));
        let this = Rc::clone(&self);
        stage.spawn(async move {
            let result = ended.await;
            this.came.show.stage().destroy(this.actor);
            result
        });
        released
    }

    fn style(&self) -> Style {
        self.came.fan.style
    }
}
