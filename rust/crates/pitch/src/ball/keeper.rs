use alloc::{boxed::Box, rc::Rc, vec::Vec};

use domain::{
    game::Match,
    ids::PlayerId,
    rules::player_location::{PlayerBox, player_box_of},
    square::Square,
    state::words::Status,
};

use super::{
    sprite::{BallSprite, CARRIED_HEIGHT},
    stands::{Slot, Stands},
};
use crate::{
    ground::Pitch,
    playback::Drawing,
    players::{PlayerSprite, Players},
    show::{Motion, Show},
    stage::{Node, Point},
};

pub struct Ball {
    pub(super) show: Show,
    pub(super) pitch: Rc<Pitch>,
    pub(super) players: Rc<Players>,
    pub(super) first: Slot,
    pub(super) spare: Slot,
    pub(super) stands: Stands,
}

#[derive(Clone, Copy)]
struct Shown {
    square: Square,
    carrier: Option<PlayerId>,
}

fn shown_balls(game: &Match) -> Vec<Shown> {
    let slots = game.balls.iter();
    let shown = slots.filter_map(|slot| {
        let square = slot.at?;
        let is_there = |player: &&domain::state::player::Player| {
            player.at == Some(square) && player_box_of(player) == PlayerBox::Pitch
        };
        let carrier = game.everyone().find(is_there).filter(|_| !slot.is_stray);
        Some(Shown {
            square,
            carrier: carrier.map(|player| player.id),
        })
    });
    shown.collect()
}

impl Ball {
    pub(super) fn gather(show: &Show, pitch: &Rc<Pitch>, players: &Rc<Players>) -> Rc<Self> {
        Rc::new(Self {
            show: show.clone(),
            pitch: Rc::clone(pitch),
            players: Rc::clone(players),
            first: Slot::default(),
            spare: Slot::default(),
            stands: Stands::default(),
        })
    }

    pub(super) fn sprite(&self) -> Option<Rc<BallSprite>> {
        self.first.borrow().clone()
    }

    fn spare_sprite(&self) -> Option<Rc<BallSprite>> {
        self.spare.borrow().clone()
    }

    pub(super) fn sprites(&self) -> impl Iterator<Item = Rc<BallSprite>> {
        [self.sprite(), self.spare_sprite(), self.in_crowd()]
            .into_iter()
            .flatten()
    }

    #[must_use]
    pub fn pose(&self) -> Option<(Point, f64)> {
        let ball = self.sprite().or_else(|| self.in_crowd())?;
        ball.is_active().then(|| (ball.position(), ball.height()))
    }

    #[must_use]
    pub fn node(&self) -> Option<Node> {
        let ball = self.sprite().or_else(|| self.in_crowd());
        ball.map(|sprite| sprite.node())
    }

    pub(super) fn tick(&self) -> Motion {
        let mut motion = Motion::Still;
        for sprite in self.sprites() {
            if sprite.tick() == Motion::Moving {
                motion = Motion::Moving;
            }
        }
        motion
    }

    pub(super) fn arrived(&self) -> Drawing {
        let arrivals: Vec<Drawing> = self.sprites().map(|sprite| sprite.arrived()).collect();
        Box::pin(async move {
            for arrival in arrivals {
                arrival.await;
            }
        })
    }

    fn bring_nearest_forward(&self, at: Point) {
        let distance = |slot: &Slot| {
            let sprite = slot.borrow();
            sprite
                .as_ref()
                .map_or(f64::INFINITY, |sprite| sprite.distance_to(at))
        };
        if distance(&self.spare) < distance(&self.first) {
            self.first.swap(&self.spare);
        }
    }

    fn placed(&self, sprite: Option<Rc<BallSprite>>, at: Point) -> Rc<BallSprite> {
        let Some(sprite) = sprite else {
            return BallSprite::new(&self.show, at);
        };
        sprite.put_down(at);
        sprite
    }

    pub(super) fn place(&self, square: Square, height: f64) {
        let at = self.pitch.get_pixel_position(square);
        self.bring_nearest_forward(at);
        let placed = self.placed(self.sprite(), at);
        placed.set_height(height);
        self.first.replace(Some(placed));
    }

    pub(super) fn leaving(&self, square: Square, height: f64) -> Option<Rc<BallSprite>> {
        let ball = self.sprite()?;
        let holders = self.players.sprites_on(square);
        let is_held = |ball: &BallSprite| holders.iter().any(|holder| ball.is_held_by(holder));
        if self.spare_sprite().is_some_and(|spare| is_held(&spare)) {
            self.first.swap(&self.spare);
            return self.sprite();
        }
        let at = self.pitch.get_pixel_position(square);
        if is_held(&ball) || ball.rests_at(at) {
            return Some(ball);
        }
        self.place(square, height);
        self.sprite()
    }

    fn pair_sprites(&self, first: Shown) {
        let carrier = first
            .carrier
            .and_then(|carrier| self.players.sprite(carrier));
        let is_bound = |ball: Option<Rc<BallSprite>>| {
            let bound = ball.zip(carrier.as_ref());
            bound.is_some_and(|(ball, carrier)| ball.is_bound_to(carrier))
        };
        if is_bound(self.sprite()) {
            return;
        }
        if is_bound(self.spare_sprite()) {
            self.first.swap(&self.spare);
            return;
        }
        self.bring_nearest_forward(self.pitch.get_pixel_position(first.square));
    }

    pub(super) fn mark_carriers(&self) {
        let carriers = self.sprites().filter_map(|sprite| sprite.carrier());
        let carriers: Vec<PlayerId> = carriers.map(|carrier| carrier.id()).collect();
        self.players.mark_carriers(&carriers);
    }

    fn marks_later(self: &Rc<Self>) -> impl FnOnce() + 'static {
        let this = Rc::clone(self);
        move || this.mark_carriers()
    }

    fn hand_to(self: &Rc<Self>, ball: &Rc<BallSprite>, carrier: &Rc<PlayerSprite>) {
        if ball.is_bound_to(carrier) {
            return;
        }
        if ball.is_held_by(carrier) || ball.rests_at(carrier.position()) {
            return ball.carry(Some(Rc::clone(carrier)));
        }
        let (settled, motion) = (ball.settled(), carrier.motion());
        let dice = self.show.playback().dice();
        let ready: Drawing = Box::pin(async move {
            settled.await;
            motion.await;
            dice.landed().await;
        });
        ball.carry_after((carrier, ready), self.marks_later());
    }

    fn forget(&self, ball: &Rc<BallSprite>) {
        for slot in [&self.first, &self.spare] {
            let is_it = |held: &mut Rc<BallSprite>| Rc::ptr_eq(held, ball);
            let forgotten = slot.borrow_mut().take_if(is_it);
            if let Some(ball) = forgotten {
                ball.destroy();
            }
        }
    }

    fn lay(
        self: &Rc<Self>,
        ball: Option<Rc<BallSprite>>,
        (square, height): (Square, f64),
    ) -> Rc<BallSprite> {
        let at = self.pitch.get_pixel_position(square);
        let ball = match ball {
            Some(ball) if ball.is_busy() => ball,
            resting => {
                let ball = self.placed(resting, at);
                ball.set_height(height);
                return ball;
            }
        };
        let (laid, marks) = (Rc::clone(&ball), self.marks_later());
        ball.drop_after(ball.settled(), move || {
            laid.put_down(at);
            laid.set_height(height);
            marks();
        });
        ball
    }

    fn clear(self: &Rc<Self>, ball: Rc<BallSprite>) -> Option<Rc<BallSprite>> {
        if !ball.is_busy() {
            ball.destroy();
            return None;
        }
        let (this, lost, marks) = (Rc::clone(self), Rc::clone(&ball), self.marks_later());
        ball.drop_after(ball.settled(), move || {
            this.forget(&lost);
            marks();
        });
        ball.is_active().then_some(ball)
    }

    fn may_hold(&self, ball: Option<&Rc<BallSprite>>, carrier: &Rc<PlayerSprite>) -> bool {
        let game = self.show.seen();
        let player = game.find(carrier.id());
        player.is_some_and(|player| player.is(Status::Active))
            || ball.is_some_and(|ball| ball.is_bound_to(carrier) || ball.is_held_by(carrier))
    }

    fn show_ball(
        self: &Rc<Self>,
        ball: Option<Rc<BallSprite>>,
        shown: Option<Shown>,
    ) -> Option<Rc<BallSprite>> {
        let Some(shown) = shown else {
            return self.clear(ball?);
        };
        let carrier = shown.carrier.and_then(|id| self.players.sprite(id));
        let holder = carrier
            .as_ref()
            .filter(|carrier| self.may_hold(ball.as_ref(), carrier));
        let Some(holder) = holder else {
            let is_out_of_sight = shown.carrier.is_some() && carrier.is_none();
            let height = if is_out_of_sight { CARRIED_HEIGHT } else { 0.0 };
            return Some(self.lay(ball, (shown.square, height)));
        };
        let held = ball.unwrap_or_else(|| BallSprite::new(&self.show, holder.position()));
        self.hand_to(&held, holder);
        Some(held)
    }

    pub(super) fn reconcile(self: &Rc<Self>) {
        let game = self.show.seen();
        let shown = shown_balls(&game);
        if shown.len() == game.balls.len() {
            self.back_on_pitch();
        }
        let (first, second) = (shown.first().copied(), shown.get(1).copied());
        if let Some(first) = first.filter(|_| second.is_some()) {
            self.pair_sprites(first);
        }
        let ball = self.show_ball(self.sprite(), first);
        self.first.replace(ball);
        let spare = self.show_ball(self.spare_sprite(), second);
        self.spare.replace(spare);
        self.mark_carriers();
    }
}
