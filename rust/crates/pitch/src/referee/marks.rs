use core::f64::consts::PI;

use crate::{
    maths::{cos, lerp, sin},
    players::PLAYER_DEPTH,
    stage::{Ease, Node, Point, Prop, Repeat, Stage, Star, Stroke, Tween},
};

const ABOVE_ALL: f64 = 400.0;
const CREAM: u32 = 0x00ff_f6d8;
const LINES: [f64; 6] = [-2.6, -2.2, -1.8, -1.35, -0.95, -0.55];
const BLOWS: u32 = 4;
const HOP: f64 = 16.0;

pub(super) fn whistle_lines(stage: &Stage, head: Point) {
    let lines = stage.graphics(stage.world());
    stage.set_position(lines, head.x, head.y);
    stage.set_depth(lines, PLAYER_DEPTH + head.y + ABOVE_ALL);
    stage.draw(lines, |pen| {
        pen.line_style(1.6, CREAM, 1.0);
        for angle in LINES {
            let at = |far: f64| Point::new(cos(angle) * far, sin(angle) * far);
            pen.line_between(at(11.0), at(16.0));
        }
    });
    let shrill = Tween::of(lines).from_to(Prop::Scale, 0.9, 1.15);
    let shrill = shrill.duration(50.0).yoyo().repeat(Repeat::Times(BLOWS));
    stage.tween(shrill.then_destroy());
}

pub(super) fn burst(stage: &Stage, at: Point) {
    let shape = Star {
        points: 9,
        inner: 6.0,
        outer: 12.0,
    };
    let star = stage.star(stage.world(), shape);
    stage.set_position(star, at.x, at.y);
    stage.set_depth(star, PLAYER_DEPTH + at.y + ABOVE_ALL);
    stage.set_fill_style(star, 0x00ff_d257, 1.0);
    stage.set_stroke_style(star, Stroke::new(1.5, 0x001b_1020, 1.0));
    let flash = Tween::of(star)
        .from_to(Prop::Scale, 0.5, 1.2)
        .from_to(Prop::Alpha, 1.0, 0.0);
    stage.tween(flash.duration(260.0).ease(Ease::QuadOut).then_destroy());
}

pub(super) fn toss(stage: &Stage, bag: Node, (from, to): (Point, Point)) {
    stage.set_depth(bag, PLAYER_DEPTH + to.y);
    let arc = Tween::count(0.0, 1.0).duration(400.0);
    let flying = stage.clone();
    stage.tween(arc.on_update(move |share| {
        let up = HOP * sin(share * PI);
        let x = lerp(from.x, to.x, share);
        let y = lerp(from.y, to.y, share * share) - up;
        flying.set_position(bag, x, y);
    }));
}
