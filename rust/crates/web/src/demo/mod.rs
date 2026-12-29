mod art;
mod board;
mod hands;
mod motion;

use std::{
    cell::{Cell, RefCell},
    rc::Rc,
};

use pitch::stage::{HitArea, Node, Point, Rect, Size, Stage, Stroke, Visibility};
use screen::{CanvasFonts, Fit, Frames, Picture, Pointers, Screen};
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};
use web_sys::HtmlCanvasElement;

use art::{checkers, frame_name, players};
use board::{COLUMNS, ROWS, WHITE, diamond, pitch, shapes, square, style, tag_style};
use hands::{Hands, open_on};
use motion::{Player, start, start_walking};

const HOME_SHIRT: u32 = 0x00d6_4545;
const AWAY_SHIRT: u32 = 0x004a_7fd6;
const HOME: [(f64, f64); 11] = [
    (8.0, 2.0),
    (8.0, 4.0),
    (8.0, 5.0),
    (8.0, 6.0),
    (8.0, 8.0),
    (6.0, 1.0),
    (6.0, 9.0),
    (5.0, 4.0),
    (5.0, 6.0),
    (3.0, 3.0),
    (2.0, 5.0),
];

#[derive(Default)]
struct Counts {
    steps: Cell<u32>,
    drawn: Cell<u32>,
}

#[wasm_bindgen]
pub struct Demo {
    stage: Stage,
    counts: Rc<Counts>,
    _frames: Frames,
    _pointers: Pointers,
}

#[wasm_bindgen]
impl Demo {
    #[must_use]
    pub fn steps(&self) -> u32 {
        self.counts.steps.get()
    }

    #[must_use]
    pub fn drawn(&self) -> u32 {
        self.counts.drawn.get()
    }

    pub fn rest(&self) {
        self.stage.set_speed(0.0);
    }
}

fn figure(stage: &Stage, number: usize, at: (f64, f64)) -> Player {
    let node = stage.container(stage.world());
    let place = square(at.0, at.1);
    stage.set_position(node, place.x, place.y);
    let shadow = stage.ellipse(node, Size::new(44.0, 18.0));
    stage.set_fill_style(shadow, 0, 0.35);
    let ring = stage.polygon(node, &diamond(0.75));
    stage.set_stroke_style(ring, Stroke::new(3.0, 0x00ff_c83a, 0.95));
    stage.set_visible(ring, number % 11 == 3);
    let texture = stage.texture("players");
    let sprite = texture.map_or(shadow, |texture| {
        stage.sprite(node, texture, &frame_name("idle", 0.0))
    });
    stage.set_origin(sprite, 0.5, 0.92);
    stage.set_tint(sprite, if number < 11 { HOME_SHIRT } else { AWAY_SHIRT });
    let area = Rect::new(Point::new(-28.0, -78.0), Size::new(56.0, 82.0));
    stage.set_draggable(node, HitArea::Rect(area));
    Player {
        node,
        sprite,
        is_running: Rc::default(),
    }
}

fn line_up(stage: &Stage) -> Vec<Rc<Player>> {
    let away = HOME.map(|(x, y)| (f64::from(COLUMNS) - 1.0 - x, f64::from(ROWS) - 1.0 - y));
    let squares = HOME.into_iter().chain(away);
    let team: Vec<Rc<Player>> = squares
        .enumerate()
        .map(|(number, at)| Rc::new(figure(stage, number, at)))
        .collect();
    for (player, home) in team.iter().zip(HOME).skip(5).step_by(2) {
        start_walking(stage, player, home);
    }
    team
}

fn tag(stage: &Stage, at: Point, words: &str) -> Node {
    let tag = stage.text(stage.world(), words, &tag_style());
    stage.set_origin(tag, 0.5, 0.0);
    stage.set_position(tag, at.x, at.y + 8.0);
    stage.set_depth(tag, 8000.0);
    tag
}

fn tile(stage: &Stage) {
    let Some(texture) = stage.texture("checkers") else {
        return;
    };
    let image = stage.image(stage.world(), texture);
    let at = square(1.0, 12.5);
    stage.set_position(image, at.x, at.y);
    stage.set_display_size(image, Size::new(48.0, 48.0));
    stage.set_angle(image, 30.0);
}

fn count_on_screen(stage: &Stage, counts: &Rc<Counts>) {
    let label = stage.text(stage.screen(), "Starting", &style(26.0, WHITE));
    stage.set_position(label, 24.0, 20.0);
    let (writer, counts) = (stage.clone(), Rc::clone(counts));
    let last = Cell::new((0, 0));
    stage.every(1000.0, move || {
        let now = (counts.steps.get(), counts.drawn.get());
        let before = last.replace(now);
        let words = format!("{} steps, {} drawn", now.0 - before.0, now.1 - before.1);
        writer.set_text(label, &words);
    });
}

fn build(stage: &Stage, screen: &Screen) -> Result<Vec<Rc<Player>>, JsValue> {
    let art = players(stage);
    screen.show_picture(art.page, Picture::Pixels(art.pixels))?;
    stage.add_texture("players", art.info);
    let late = checkers(stage);
    let arrived = screen.stream_pixels(late.page, late.pixels);
    let waiting = stage.clone();
    stage.spawn(async move {
        arrived.await;
        waiting.add_texture("checkers", late.info);
        tile(&waiting);
    });
    let grass = pitch(stage);
    stage.set_visible(grass, Visibility::Shown);
    shapes(stage);
    tag(stage, square(9.0, 5.0), "D 3+  R 2+");
    let team = line_up(stage);
    start(stage);
    Ok(team)
}

#[wasm_bindgen]
pub fn demo(canvas: &HtmlCanvasElement) -> Result<Demo, JsValue> {
    let container = canvas
        .parent_element()
        .ok_or_else(|| JsValue::from_str("Put the canvas in a container"))?;
    let fit = Fit::new(canvas, &container)?;
    let size = fit.refit()?.unwrap_or(Size::new(1.0, 1.0));
    let stage = Stage::new(Rc::new(CanvasFonts::new()?), size);
    let screen = Screen::new(canvas, &stage)?;
    let team = build(&stage, &screen)?;
    let counts = Rc::new(Counts::default());
    count_on_screen(&stage, &counts);
    open_on(&stage, square(9.5, 5.0));
    let hands = Hands {
        stage: stage.clone(),
        players: team.clone(),
        held: Cell::new(None),
        loupe: RefCell::new(None),
    };
    let pointers = Pointers::new(canvas, move |input| hands.take(&input))?;
    let (actor, seen) = (stage.clone(), Rc::clone(&counts));
    let frames = Frames::run(move |delta| {
        if let Ok(Some(size)) = fit.refit() {
            actor.resize(size);
        }
        actor.step(delta);
        for player in &team {
            player.show_pose(&actor);
        }
        seen.steps.set(seen.steps.get() + 1);
        if screen.show(&actor).is_ok_and(|is_drawn| is_drawn) {
            seen.drawn.set(seen.drawn.get() + 1);
        }
    })?;
    Ok(Demo {
        stage,
        counts,
        _frames: frames,
        _pointers: pointers,
    })
}
