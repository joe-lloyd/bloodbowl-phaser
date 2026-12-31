use alloc::rc::Rc;

use domain::{ids::PlayerId, rules::pitch_squares::is_on_pitch, square::Square};

use super::{
    keeper::Ball,
    sprite::{BallSprite, Style},
    stands::Thrower,
};
use crate::{stage::Point, tasks::Moment};

const CROWD_HEIGHT: f64 = 2.0;
const OUTWARD: [(i8, i8); 8] = [
    (0, -1),
    (0, 1),
    (-1, 0),
    (1, 0),
    (-1, -1),
    (1, -1),
    (-1, 1),
    (1, 1),
];

impl Ball {
    pub(crate) fn crowd_beside(&self, square: Square) -> Option<Square> {
        let game = self.show.seen();
        let around = OUTWARD.map(|(x, y)| square.plus(Square::new(x, y)));
        let mut outside = around
            .into_iter()
            .filter(|beside| !is_on_pitch(&game.format, *beside));
        outside.next()
    }

    fn move_to_crowd(&self, ball: Rc<BallSprite>) {
        for slot in [&self.first, &self.spare] {
            let is_it = |held: &mut Rc<BallSprite>| Rc::ptr_eq(held, &ball);
            slot.borrow_mut().take_if(is_it);
        }
        if self.sprite().is_none() {
            self.first.swap(&self.spare);
        }
        ball.carry(ball.carrier());
        self.stands.ball.replace(Some(ball));
    }

    pub(super) fn go_with(&self, victim: PlayerId) {
        if self.show.seen().balls.iter().all(|slot| slot.at.is_some()) {
            return;
        }
        let is_his = |ball: &Rc<BallSprite>| ball.carrier().is_some_and(|it| it.id() == victim);
        if let Some(ball) = self.sprites().find(is_his) {
            self.move_to_crowd(ball);
        }
    }

    pub(crate) fn fall_into_crowd(&self, to: Point) {
        let ball = self.stands.ball.borrow().clone();
        if let Some(ball) = ball.filter(|ball| ball.carrier().is_some()) {
            self.drop_in_crowd(&ball, to);
        }
    }

    pub(crate) fn drop_in_crowd(&self, ball: &Rc<BallSprite>, to: Point) -> Moment {
        let landed = ball.hop_into_crowd(to);
        self.mark_carriers();
        landed
    }

    pub(crate) fn leave_pitch(&self, into: Square) -> Rc<BallSprite> {
        if let Some(ball) = self.stands.ball.borrow().clone() {
            return ball;
        }
        let at = self.pitch.get_pixel_position(into);
        let has_one_ball = self.show.seen().balls.len() == 1;
        let loose = self
            .sprites()
            .filter(|ball| has_one_ball || ball.carrier().is_none());
        let nearest = loose.min_by(|a, b| a.distance_to(at).total_cmp(&b.distance_to(at)));
        let ball = nearest.unwrap_or_else(|| {
            let ball = BallSprite::new(&self.show, at);
            ball.set_height(CROWD_HEIGHT);
            ball
        });
        self.move_to_crowd(Rc::clone(&ball));
        ball
    }

    pub(crate) fn is_in_crowd(&self, ball: &Rc<BallSprite>) -> bool {
        self.in_crowd().is_some_and(|held| Rc::ptr_eq(&held, ball))
    }

    pub(crate) fn hand_to_crowd(&self, thrower: Rc<dyn Thrower>) {
        self.stands.thrower.replace(Some(thrower));
    }

    pub(super) async fn thrown_by_crowd(&self, to: Point) -> Style {
        let Some(thrower) = self.stands.thrower.take() else {
            return Style::PLAIN;
        };
        let style = thrower.style();
        thrower.throw_to(to).await;
        style
    }

    pub(super) fn in_crowd(&self) -> Option<Rc<BallSprite>> {
        self.stands.ball.borrow().clone()
    }

    pub(super) fn back_on_pitch(&self) {
        if let Some(ball) = self.stands.ball.take() {
            self.first.swap(&self.spare);
            if let Some(stale) = self.first.replace(Some(ball)) {
                stale.destroy();
            }
        }
    }
}
