use alloc::rc::Rc;

use super::{
    actor::{Actor, Fade, Run},
    clips::beat,
    coach, goblin,
    route::Route,
};
use crate::{
    figures::Facing,
    players::PlayerSprite,
    show::Show,
    stage::{Playing, Point, Tween},
    tasks::Stopped,
};

const GRAB: f64 = 40.0;
const DASH_SPEED: f64 = 0.42;
const LONGEST_DASH_MS: f64 = 1900.0;
const GRAB_MS: f64 = 550.0;
const DRAG_SPEED: f64 = 0.33;
const LONGEST_DRAG_MS: f64 = 3000.0;

pub(super) enum Body {
    Coach(Rc<Actor>),
    Player(Rc<PlayerSprite>),
}

pub(super) struct Fallen {
    pub(super) body: Body,
    pub(super) feet: Facing,
    pub(super) home: Route,
}

impl Body {
    fn lie(&self, (at, feet): (Point, Facing), dragged: f64) {
        match self {
            Self::Coach(coach) => coach.pose(&coach::DRAGGED, (at, feet), dragged),
            Self::Player(player) => {
                player.set_facing(feet);
                player.set_position(at);
            }
        }
    }
}

fn turned(facing: Facing, eighths: usize) -> Facing {
    let mut round = Facing::ALL.into_iter().cycle();
    round.by_ref().find(|known| *known == facing);
    let after = (eighths + Facing::ALL.len() - 1) % Facing::ALL.len();
    round.nth(after).unwrap_or(facing)
}

fn swung((from, to): (Facing, Facing), share: f64) -> Facing {
    let all = Facing::ALL.len();
    let turn = (0..all).find(|eighths| turned(from, *eighths) == to);
    let turn = turn.unwrap_or(0);
    let some = |eighths: usize| {
        let parts = (1..=eighths).filter(|part| f64_of(*part) <= share * f64_of(eighths));
        parts.count()
    };
    if turn > all / 2 {
        turned(from, all - some(all - turn))
    } else {
        turned(from, some(turn))
    }
}

fn f64_of(count: usize) -> f64 {
    u32::try_from(count).map_or(0.0, f64::from)
}

pub(super) fn time_for(route: &Route, (speed, longest): (f64, f64)) -> f64 {
    (route.length() / speed).clamp(1.0, longest)
}

impl Fallen {
    pub(super) fn grab(&self) -> Point {
        self.home.step(GRAB).at
    }

    pub(super) fn dash(goblin: &Rc<Actor>, route: Route) -> Playing {
        goblin.run(Run {
            gait: &goblin::DASH,
            ms: time_for(&route, (DASH_SPEED, LONGEST_DASH_MS)),
            route,
            fade: Fade::In,
        })
    }

    pub(super) async fn haul(self, show: &Show, goblin: Rc<Actor>) -> Result<(), Stopped> {
        let this = Rc::new(self);
        this.swing_round(show, &goblin).await?;
        this.drag(show, goblin).await
    }

    fn swing_round(self: &Rc<Self>, show: &Show, goblin: &Rc<Actor>) -> Playing {
        let held = self.home.step(GRAB);
        goblin.pose(&goblin::CROUCH, (held.at, held.facing), 0.0);
        let (this, lies) = (Rc::clone(self), self.home.step(0.0));
        let goblin = Rc::clone(goblin);
        let turn = (self.feet, turned(lies.facing, Facing::ALL.len() / 2));
        let swing = Tween::count(0.0, 1.0).duration(beat(GRAB_MS));
        let swing = swing.on_update(move |share| {
            if goblin.is_here() {
                this.body.lie((lies.at, swung(turn, share)), 0.0);
            }
        });
        show.stage().tween(swing)
    }

    fn drag(self: &Rc<Self>, show: &Show, goblin: Rc<Actor>) -> Playing {
        let (this, length) = (Rc::clone(self), self.home.length());
        let ms = time_for(&self.home, (DRAG_SPEED, LONGEST_DRAG_MS));
        let ahead = self.home.clone().and_on(GRAB);
        let pull = Tween::count(0.0, length).duration(ms);
        show.stage().tween(pull.on_update(move |dragged| {
            if !goblin.is_here() {
                return;
            }
            let (body, front) = (ahead.step(dragged), ahead.step(dragged + GRAB));
            let feet = turned(body.facing, Facing::ALL.len() / 2);
            this.body.lie((body.at, feet), dragged);
            goblin.pose(&goblin::DRAG, (front.at, front.facing), dragged);
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::{swung, turned};
    use crate::figures::Facing;

    #[test]
    fn a_body_swings_round_the_short_way() {
        assert_eq!(turned(Facing::S, 0), Facing::S);
        assert_eq!(turned(Facing::Sw, 1), Facing::S);
        let swing = |to| [0.0, 0.5, 1.0].map(|share| swung((Facing::S, to), share));
        assert_eq!(swing(Facing::E), [Facing::S, Facing::Se, Facing::E]);
        assert_eq!(swing(Facing::W), [Facing::S, Facing::Sw, Facing::W]);
        assert_eq!(swing(Facing::S), [Facing::S; 3]);
    }
}
