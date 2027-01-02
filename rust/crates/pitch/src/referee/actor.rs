use alloc::{rc::Rc, vec::Vec};
use core::cell::Cell;

use super::{
    clips::{Clip, Gait},
    route::Route,
};
use crate::{
    figures::Facing,
    maths::lerp,
    players::PLAYER_DEPTH,
    show::{Kit, Show},
    stage::{Flip, Node, Playing, Point, Size, TextureId, Tween},
};

const SCALE: f64 = 0.5;
const FEET: f64 = 150.0 / 190.0;
const HEAD: f64 = -47.0;
const FADE_MS: f64 = 220.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Hand {
    Right,
    Left,
}

impl Hand {
    pub(super) const fn facing(self) -> Facing {
        match self {
            Self::Right => Facing::Ne,
            Self::Left => Facing::Sw,
        }
    }

    pub(super) const fn sign(self) -> f64 {
        match self {
            Self::Right => 1.0,
            Self::Left => -1.0,
        }
    }

    pub(super) const fn other(self) -> Self {
        match self {
            Self::Right => Self::Left,
            Self::Left => Self::Right,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Fade {
    In,
    Out,
    None,
}

impl Fade {
    fn alpha(self, (elapsed, ms): (f64, f64)) -> f64 {
        let alpha = match self {
            Self::In => elapsed / FADE_MS,
            Self::Out => (ms - elapsed) / FADE_MS,
            Self::None => 1.0,
        };
        alpha.clamp(0.0, 1.0)
    }
}

#[derive(Clone, Copy)]
pub(super) struct Trip {
    pub(super) to: Point,
    pub(super) ms: f64,
}

pub(super) struct Run {
    pub(super) gait: &'static Gait,
    pub(super) route: Route,
    pub(super) ms: f64,
    pub(super) fade: Fade,
}

#[derive(Clone, Copy)]
pub(super) struct Costume {
    pub(super) who: &'static str,
    pub(super) texture: TextureId,
    pub(super) kit: Option<Kit>,
}

pub(super) struct Actor {
    show: Show,
    who: &'static str,
    node: Node,
    layers: Vec<(Node, &'static str)>,
    hand: Hand,
    turn: Cell<u32>,
}

impl Actor {
    pub(super) fn enter(
        show: &Show,
        Costume { who, texture, kit }: Costume,
        (at, hand): (Point, Hand),
    ) -> Rc<Self> {
        let stage = show.stage();
        let node = stage.container(stage.world());
        let shadow = stage.ellipse(node, Size::new(32.0, 13.0));
        stage.set_position(shadow, 0.0, 1.0);
        stage.set_fill_style(shadow, 0, 0.25);
        let tints = kit.map(|kit| [("kit1:", kit.primary), ("kit2:", kit.secondary)]);
        let looks = core::iter::once(("", None)).chain(
            tints
                .into_iter()
                .flatten()
                .map(|(layer, tint)| (layer, Some(tint))),
        );
        let layers = looks.map(|(layer, tint)| {
            let sprite = stage.sprite(node, texture, super::clips::BAG);
            stage.set_origin(sprite, 0.5, FEET);
            stage.set_scale(sprite, SCALE);
            if let Some(tint) = tint {
                stage.set_tint(sprite, tint);
            }
            (sprite, layer)
        });
        let actor = Rc::new(Self {
            show: show.clone(),
            who,
            node,
            layers: layers.collect(),
            hand,
            turn: Cell::default(),
        });
        actor.stand_at(at);
        stage.set_alpha(node, 0.0);
        actor
    }

    pub(super) fn position(&self) -> Point {
        self.show.stage().position(self.node)
    }

    pub(super) fn head(&self) -> Point {
        let at = self.position();
        Point::new(at.x, at.y + HEAD)
    }

    fn stand_at(&self, at: Point) {
        let stage = self.show.stage();
        stage.set_position(self.node, at.x, at.y);
        stage.set_depth(self.node, PLAYER_DEPTH + at.y);
    }

    fn set_alpha(&self, alpha: f64) {
        self.show.stage().set_alpha(self.node, alpha);
    }

    fn draw(&self, name: &str, flip: Flip) {
        let stage = self.show.stage();
        for (layer, prefix) in &self.layers {
            stage.set_flip_x(*layer, flip);
            stage.set_frame(*layer, &alloc::format!("{prefix}{name}"));
        }
    }

    fn show_frame(&self, clip: &Clip, elapsed: f64) {
        let flip = match self.hand {
            Hand::Right => Flip::AsDrawn,
            Hand::Left => Flip::Mirrored,
        };
        self.draw(&clip.frame(self.who, elapsed), flip);
    }

    pub(super) fn pose(&self, gait: &Gait, (at, facing): (Point, Facing), distance: f64) {
        let flip = if Gait::is_mirrored(facing) {
            Flip::Mirrored
        } else {
            Flip::AsDrawn
        };
        self.stand_at(at);
        self.draw(&gait.frame(self.who, facing, distance), flip);
    }

    fn take_turn(&self) -> u32 {
        let turn = self.turn.get().wrapping_add(1);
        self.turn.set(turn);
        turn
    }

    pub(super) fn run(self: &Rc<Self>, run: Run) -> Playing {
        let (this, turn) = (Rc::clone(self), self.take_turn());
        let Run {
            gait,
            route,
            ms,
            fade,
        } = run;
        let length = route.length();
        let count = Tween::count(0.0, ms).duration(ms);
        self.show.stage().tween(count.on_update(move |elapsed| {
            if this.turn.get() == turn {
                let distance = length * elapsed / ms;
                let step = route.step(distance);
                this.pose(gait, (step.at, step.facing), distance);
                this.set_alpha(fade.alpha((elapsed, ms)));
            }
        }))
    }

    pub(super) fn act(self: &Rc<Self>, clip: &'static Clip) -> Playing {
        let to = self.position();
        let trip = Trip {
            to,
            ms: clip.length(),
        };
        self.go(clip, trip)
    }

    pub(super) fn go(self: &Rc<Self>, clip: &'static Clip, trip: Trip) -> Playing {
        let turn = self.take_turn();
        self.show_frame(clip, 0.0);
        let (this, from) = (Rc::clone(self), self.position());
        let Trip { to, ms } = trip;
        let whole = clip.lasts(ms);
        let count = Tween::count(0.0, whole).duration(whole);
        self.show.stage().tween(count.on_update(move |elapsed| {
            if this.turn.get() != turn {
                return;
            }
            this.show_frame(clip, elapsed);
            let share = (elapsed / ms).clamp(0.0, 1.0);
            this.stand_at(Point::new(
                lerp(from.x, to.x, share),
                lerp(from.y, to.y, share),
            ));
            this.set_alpha(1.0);
        }))
    }

    pub(super) fn is_here(&self) -> bool {
        self.show.stage().is_alive(self.node)
    }

    pub(super) fn leave(&self) {
        self.take_turn();
        if self.is_here() {
            self.show.stage().destroy(self.node);
        }
    }
}
