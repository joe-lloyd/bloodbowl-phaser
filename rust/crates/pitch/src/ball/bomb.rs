use domain::{
    events::{BombExploded, BombThrown, Event},
    square::Square,
};

use super::keeper::Ball;
use crate::{
    ground::Leave,
    iso::{TILE_HEIGHT, grid_point_to_pixel},
    maths::{hypot, lerp, sin},
    players::PLAYER_DEPTH,
    show::on,
    stage::{Ease, Node, Point, Prop, Rect, Repeat, Size, Stage, Star, Stroke, Tween},
};
use alloc::rc::Rc;
use core::f64::consts::PI;

const BOMB_DEPTH: f64 = 120.0;
const THROW_MS: f64 = 600.0;
const SPIN: f64 = 0.18;

fn body(stage: &Stage, bomb: Node) {
    let body = stage.graphics(bomb);
    stage.draw(body, |pen| {
        pen.fill_style(0x001a_1a1a, 1.0);
        pen.line_style(1.5, 0, 1.0);
        pen.fill_circle((0.0, 2.0), 16.0);
        pen.stroke_circle((0.0, 2.0), 16.0);
        pen.fill_style(0x005a_5a5a, 0.9);
        pen.fill_circle((-5.0, -3.0), 4.0);
    });
    let fuse = stage.graphics(bomb);
    stage.draw(fuse, |pen| {
        pen.fill_style(0x003a_3a3a, 1.0);
        pen.fill_rect(Rect::new(Point::new(-4.0, -16.0), Size::new(8.0, 6.0)));
        pen.line_style(2.5, 0x008b_5a2b, 1.0);
        pen.begin_path();
        pen.move_to((0.0, -14.0));
        pen.line_to((4.0, -20.0));
        pen.line_to((0.0, -25.0));
        pen.stroke_path();
    });
}

fn bomb_sprite(stage: &Stage, at: Point) -> Node {
    let bomb = stage.container(stage.world());
    stage.set_position(bomb, at.x, at.y);
    stage.set_depth(bomb, BOMB_DEPTH);
    body(stage, bomb);
    let star = Star {
        points: 5,
        inner: 2.0,
        outer: 5.0,
    };
    let spark = stage.star(bomb, star);
    stage.set_position(spark, 0.0, -26.0);
    stage.set_fill_style(spark, 0x00ff_cc33, 1.0);
    stage.set_stroke_style(spark, Stroke::new(1.0, 0x00ff_6600, 1.0));
    let glow = Tween::of(spark).to(Prop::Scale, 1.6).to(Prop::Alpha, 0.7);
    stage.tween(glow.duration(180.0).yoyo().repeat(Repeat::Forever));
    bomb
}

fn throw(ball: &Rc<Ball>, thrown: &BombThrown) {
    let (stage, pitch) = (ball.show.stage(), &ball.pitch);
    let from = pitch.get_pixel_position(thrown.from);
    let to = pitch.get_pixel_position(thrown.to);
    let bomb = bomb_sprite(stage, from);
    pitch.mark_ball_landing(thrown.to);
    let arc = (50.0 + hypot(to.x - from.x, to.y - from.y) * 0.25).min(160.0);
    let sky = stage.clone();
    let flight = Tween::count(0.0, 1.0)
        .duration(THROW_MS)
        .ease(Ease::QuadInOut);
    let flight = flight.on_update(move |share| {
        let lift = arc * sin(PI * share);
        let (x, y) = (lerp(from.x, to.x, share), lerp(from.y, to.y, share));
        sky.set_position(bomb, x, y - lift);
        sky.set_rotation(bomb, sky.rotation(bomb) + SPIN);
    });
    let (sky, pitch) = (stage.clone(), Rc::clone(pitch));
    stage.tween(flight.on_complete(move || {
        sky.destroy(bomb);
        pitch.clear_ball_landing(Leave::Landed);
    }));
}

fn scorch(stage: &Stage, (x, y): (f64, f64), depth: f64) {
    let area = stage.graphics(stage.world());
    stage.set_depth(area, depth + 50.0);
    let corners = [
        (x - 1.0, y - 1.0),
        (x + 2.0, y - 1.0),
        (x + 2.0, y + 2.0),
        (x - 1.0, y + 2.0),
    ];
    stage.draw(area, |pen| {
        pen.fill_style(0x00ff_7722, 0.35);
        pen.fill_points(&corners.map(|(x, y)| grid_point_to_pixel(x, y)));
    });
    let fade = Tween::of(area).to(Prop::Alpha, 0.0).duration(550.0);
    stage.tween(fade.ease(Ease::QuadOut).then_destroy());
}

fn explode(ball: &Rc<Ball>, bomb: &BombExploded) {
    let stage = ball.show.stage();
    let centre = ball.pitch.get_pixel_position(Square::of(bomb.x, bomb.y));
    let depth = PLAYER_DEPTH + centre.y;
    scorch(stage, (f64::from(bomb.x), f64::from(bomb.y)), depth);
    let fireball = stage.graphics(stage.world());
    stage.set_depth(fireball, depth + 60.0);
    stage.draw(fireball, |pen| {
        let rings = [
            (0x00ff_4400, 0.55, 1.5),
            (0x00ff_aa22, 0.7, 0.95),
            (0x00ff_ffdd, 0.9, 0.45),
        ];
        for (color, alpha, size) in rings {
            pen.fill_style(color, alpha);
            pen.fill_circle((0.0, 0.0), TILE_HEIGHT * size);
        }
    });
    stage.set_position(fireball, centre.x, centre.y);
    stage.set_scale(fireball, 0.3);
    let burst = Tween::of(fireball)
        .to(Prop::Scale, 1.15)
        .to(Prop::Alpha, 0.0);
    stage.tween(burst.duration(500.0).ease(Ease::QuadOut).then_destroy());
    stage.camera().shake(220.0, 0.006);
}

pub(super) fn listen_to_bombs(ball: &Rc<Ball>) {
    let this = Rc::clone(ball);
    on!(ball.show, Handlers, Event::BombThrown(thrown) => throw(&this, thrown));
    let this = Rc::clone(ball);
    on!(ball.show, Handlers, Event::BombExploded(bomb) => explode(&this, bomb));
}
