use alloc::{rc::Rc, vec::Vec};
use core::cell::Cell;

use super::clips::Clip;
use crate::{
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

#[derive(Clone, Copy)]
pub(super) struct Trip {
    pub(super) to: Point,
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
            turn: Cell::default(),
        });
        actor.stand_at(at);
        actor.set_hand(hand);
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

    pub(super) fn set_hand(&self, hand: Hand) {
        let flip = match hand {
            Hand::Right => Flip::AsDrawn,
            Hand::Left => Flip::Mirrored,
        };
        for (layer, _) in &self.layers {
            self.show.stage().set_flip_x(*layer, flip);
        }
    }

    fn stand_at(&self, at: Point) {
        let stage = self.show.stage();
        stage.set_position(self.node, at.x, at.y);
        stage.set_depth(self.node, PLAYER_DEPTH + at.y);
    }

    fn show_frame(&self, clip: &Clip, elapsed: f64) {
        let name = clip.frame(self.who, elapsed);
        for (layer, prefix) in &self.layers {
            let frame = alloc::format!("{prefix}{name}");
            self.show.stage().set_frame(*layer, &frame);
        }
    }

    pub(super) fn act(self: &Rc<Self>, clip: &'static Clip) -> Playing {
        let to = self.position();
        let trip = Trip {
            to,
            ms: clip.length(),
            fade: Fade::None,
        };
        self.go(clip, trip)
    }

    pub(super) fn go(self: &Rc<Self>, clip: &'static Clip, trip: Trip) -> Playing {
        let turn = self.turn.get().wrapping_add(1);
        self.turn.set(turn);
        self.show_frame(clip, 0.0);
        let (this, from) = (Rc::clone(self), self.position());
        let Trip { to, ms, fade } = trip;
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
            let alpha = match fade {
                Fade::In => elapsed / FADE_MS,
                Fade::Out => (ms - elapsed) / FADE_MS,
                Fade::None => 1.0,
            };
            this.show
                .stage()
                .set_alpha(this.node, alpha.clamp(0.0, 1.0));
        }))
    }

    pub(super) fn leave(&self) {
        self.turn.set(self.turn.get().wrapping_add(1));
        if self.show.stage().is_alive(self.node) {
            self.show.stage().destroy(self.node);
        }
    }
}
