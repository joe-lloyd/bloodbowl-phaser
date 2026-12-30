use std::{cell::Cell, rc::Rc};

use pitch::{
    maths::{hypot, lerp},
    stage::{Ease, Flip, Node, Playing, Point, Prop, Repeat, Size, Stage, Tween},
    tasks::{Moment, Stopped},
};

use super::{
    art::frame_name,
    board::{badge, callout_style, spark, square, swirl, target},
};

const STEP_MS: f64 = 200.0;

pub(super) struct Player {
    pub(super) node: Node,
    pub(super) sprite: Node,
    pub(super) is_running: Rc<Cell<bool>>,
}

impl Player {
    pub(super) fn show_pose(&self, stage: &Stage) {
        let clip = if self.is_running.get() { "run" } else { "idle" };
        stage.set_frame(self.sprite, &frame_name(clip, stage.now()));
        stage.set_depth(self.node, 100.0 + stage.position(self.node).y);
    }
}

async fn walk(stage: Stage, player: Rc<Player>, home: (f64, f64)) -> Result<(), Stopped> {
    let steps = [(1.0, 0.0), (2.0, 1.0), (1.0, 1.0), (0.0, 0.0)];
    loop {
        player.is_running.set(true);
        for (x, y) in steps {
            let to = square(home.0 + x, home.1 + y);
            let is_left = to.x < stage.position(player.node).x;
            let flip = if is_left {
                Flip::Mirrored
            } else {
                Flip::AsDrawn
            };
            stage.set_flip_x(player.sprite, flip);
            let step = Tween::of(player.node).to(Prop::X, to.x).to(Prop::Y, to.y);
            stage.tween(step.duration(STEP_MS)).await?;
        }
        player.is_running.set(false);
        stage.wait(900.0).await;
    }
}

pub(super) fn start_walking(stage: &Stage, player: &Rc<Player>, home: (f64, f64)) {
    let work = walk(stage.clone(), Rc::clone(player), home);
    stage.spawn_for(player.node, work);
}

fn make_ball(stage: &Stage) -> Node {
    let ball = stage.container(stage.world());
    let leather = stage.ellipse(ball, Size::new(18.0, 12.0));
    stage.set_fill_style(leather, 0x008b_4513, 1.0);
    let laces = stage.graphics(ball);
    stage.draw(laces, |pen| {
        pen.line_style(1.5, 0x00ff_ffff, 1.0);
        pen.line_between((-4.0, 0.0), (4.0, 0.0));
    });
    stage.set_depth(ball, 9000.0);
    ball
}

fn fly(stage: &Stage, ball: Node, (from, to): (Point, Point)) -> Playing {
    let (mover, starter, ender) = (stage.clone(), stage.clone(), stage.clone());
    let height = hypot(to.x - from.x, to.y - from.y) * 0.4;
    stage.tween(
        Tween::count(0.0, 1.0)
            .duration(900.0)
            .delay(150.0)
            .on_start(move || starter.set_scale(ball, 1.3))
            .on_complete(move || ender.set_scale(ball, 1.0))
            .on_update(move |share| {
                let lift = 4.0 * height * share * (1.0 - share);
                let (x, y) = (lerp(from.x, to.x, share), lerp(from.y, to.y, share));
                mover.set_position(ball, x, y - lift);
                mover.set_rotation(ball, mover.rotation(ball) + 0.25);
            }),
    )
}

async fn trail(stage: Stage, ball: Node) {
    let line = stage.graphics(stage.world());
    stage.set_depth(line, 8999.0);
    let mut points: Vec<Point> = Vec::new();
    while stage.is_alive(ball) {
        stage.next_step().await;
        points.push(stage.position(ball));
        let extra = points.len().saturating_sub(18);
        points.drain(..extra);
        stage.draw(line, |pen| {
            pen.clear();
            for (index, (from, to)) in (1_u8..).zip(points.iter().zip(points.iter().skip(1))) {
                let share = f64::from(index) / 18.0;
                pen.line_style(4.0 * share, 0x00ed_cd8f, share * 0.8);
                pen.line_between(*from, *to);
            }
        });
    }
    stage.destroy(line);
}

async fn passes(stage: Stage, landed: Moment) -> Result<(), Stopped> {
    let ball = make_ball(&stage);
    stage.spawn(trail(stage.clone(), ball));
    let stops = [(5.0, 2.0), (14.0, 8.0), (9.0, 5.0), (3.0, 8.0)].map(|(x, y)| square(x, y));
    let mut from = square(9.0, 5.0);
    for to in stops.into_iter().cycle() {
        let tile = target(&stage, stage.world());
        stage.set_position(tile, to.x, to.y);
        stage.set_depth(tile, 6.0);
        stage.set_scale(tile, 0.7);
        stage.tween(
            Tween::of(tile)
                .to(Prop::Scale, 1.0)
                .duration(320.0)
                .ease(Ease::BackOut),
        );
        fly(&stage, ball, (from, to)).await?;
        landed.fire();
        let leave = Tween::of(tile).to(Prop::Alpha, 0.0).to(Prop::Scale, 1.7);
        stage.tween(leave.duration(480.0).ease(Ease::QuadOut).then_destroy());
        from = to;
        stage.wait(400.0).await;
    }
    Ok(())
}

pub(super) fn callout(stage: &Stage, at: Point, words: &str) {
    let text = stage.text(stage.world(), words, &callout_style());
    stage.set_origin(text, 0.5, 1.0);
    stage.set_position(text, at.x, at.y);
    stage.set_depth(text, 20_000.0);
    stage.set_alpha(text, 0.0);
    stage.set_scale(text, 0.62);
    stage.set_angle(text, -6.0);
    let grow = Tween::of(text)
        .to(Prop::Alpha, 1.0)
        .to(Prop::Scale, 1.1)
        .to(Prop::Angle, -2.0)
        .duration(130.0)
        .ease(Ease::CubicOut);
    let settle = Tween::of(text)
        .to(Prop::Scale, 1.0)
        .to(Prop::Angle, 0.0)
        .duration(110.0)
        .ease(Ease::SineInOut)
        .hold(1500.0);
    let leave = Tween::of(text)
        .to(Prop::Alpha, 0.0)
        .to(Prop::Y, at.y - 24.0)
        .duration(300.0)
        .ease(Ease::QuadIn)
        .then_destroy();
    stage.chain(vec![grow, settle, leave]);
}

fn pulse(stage: &Stage) {
    let star = spark(stage, stage.world());
    let at = square(-1.5, 5.0);
    stage.set_position(star, at.x, at.y);
    stage.tween(
        Tween::of(star)
            .from_to(Prop::Scale, 1.0, 1.6)
            .to(Prop::Alpha, 0.7)
            .duration(700.0)
            .yoyo()
            .repeat(Repeat::Forever),
    );
    let tile = target(stage, stage.world());
    let at = square(10.0, 2.0);
    stage.set_position(tile, at.x, at.y);
    stage.tween(
        Tween::of(tile)
            .from_to(Prop::FillAlpha, 0.1, 0.7)
            .duration(700.0)
            .ease(Ease::SineInOut)
            .yoyo()
            .repeat(Repeat::Forever),
    );
}

fn spin(stage: &Stage) {
    let wheel = stage.graphics(stage.world());
    let at = square(20.5, 5.0);
    stage.set_position(wheel, at.x, at.y);
    let drawer = stage.clone();
    stage.tween(
        Tween::count(0.0, std::f64::consts::TAU)
            .duration(1400.0)
            .repeat(Repeat::Forever)
            .on_update(move |turn| drawer.draw(wheel, |pen| swirl(pen, turn))),
    );
}

fn hop(stage: &Stage, sprites: &[Node]) {
    let jump = Tween::of_all(sprites).to(Prop::Y, -13.0).duration(155.0);
    let bounce = jump.ease(Ease::SineInOut).yoyo().repeat(Repeat::Times(1));
    stage.tween(bounce);
}

pub(super) fn start(stage: &Stage, team: &[Rc<Player>]) {
    let landed = Moment::new();
    let sprites: Vec<Node> = team.iter().take(5).map(|player| player.sprite).collect();
    stage.spawn(passes(stage.clone(), landed.clone()));
    pulse(stage);
    spin(stage);
    let shouter = stage.clone();
    stage.spawn(async move {
        landed.await;
        callout(&shouter, square(5.0, 0.0), "CAUGHT!");
        hop(&shouter, &sprites);
    });
    let mark = badge(stage, stage.world(), square(12.0, 5.0));
    stage.set_depth(mark, 5000.0);
    stage.set_scale(mark, 1.5);
}
