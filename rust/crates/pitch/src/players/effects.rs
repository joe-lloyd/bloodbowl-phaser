use crate::{
    maths::floor,
    stage::{Ease, Node, Point, Prop, Size, Stage, Tween},
};

const FLECKS: [f64; 4] = [-11.0, -6.0, 8.0, 13.0];

pub(crate) fn throw_gesture(stage: &Stage, figure: Node, direction: f64) {
    stage.chain(alloc::vec![
        turn(figure, (direction * 16.0, 130.0, Ease::SineOut)),
        turn(figure, (0.0, 220.0, Ease::SineInOut)),
    ]);
}

pub(crate) fn kick_gesture(stage: &Stage, figure: Node, direction: f64) {
    stage.chain(alloc::vec![
        turn(figure, (-direction * 8.0, 90.0, Ease::SineOut)),
        turn(figure, (direction * 20.0, 110.0, Ease::BackOut)),
        turn(figure, (0.0, 200.0, Ease::SineInOut)),
    ]);
}

fn turn(figure: Node, (angle, ms, ease): (f64, f64, Ease)) -> Tween {
    Tween::of(figure)
        .to(Prop::Angle, angle)
        .duration(ms)
        .ease(ease)
}

pub(crate) fn glint(stage: &Stage, at: Point, depth: f64) {
    let flash = stage.graphics(stage.world());
    stage.set_position(flash, at.x, at.y);
    stage.set_depth(flash, depth);
    let spikes = [
        [(-2.0, -4.0), (1.0, -3.0), (-6.0, -13.0)],
        [(4.0, -2.0), (4.0, 1.0), (13.0, -5.0)],
        [(1.0, 3.0), (4.0, 2.0), (8.0, 10.0)],
        [(-4.0, 0.0), (-3.0, 3.0), (-12.0, 5.0)],
    ];
    stage.draw(flash, |pen| {
        pen.fill_style(0x00ff_ed94, 1.0);
        for spike in spikes {
            pen.fill_triangle(spike.map(Point::from));
        }
    });
    let fade = Tween::of(flash)
        .to(Prop::Scale, 1.4)
        .to(Prop::Alpha, 0.0)
        .duration(145.0);
    stage.tween(fade.then_destroy());
}

pub(crate) fn kick_up_turf(stage: &Stage, feet: Point, (spread, depth): (f64, f64)) {
    for dx in FLECKS {
        let fleck = stage.ellipse(stage.world(), Size::new(3.0, 1.8));
        stage.set_position(fleck, feet.x + dx, feet.y);
        stage.set_fill_style(fleck, 0x00d2_c493, 0.65);
        stage.set_depth(fleck, depth);
        let far = dx.abs();
        let rise = far - 5.0 * floor(far / 5.0) + 3.0;
        let flight = Tween::of(fleck)
            .to(Prop::X, feet.x + dx * spread)
            .to(Prop::Y, feet.y - rise)
            .to(Prop::Alpha, 0.0)
            .duration(215.0);
        stage.tween(flight.then_destroy());
    }
}
