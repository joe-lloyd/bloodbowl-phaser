use alloc::{
    format,
    rc::Rc,
    string::{String, ToString as _},
    sync::Arc,
    vec,
    vec::Vec,
};
use core::cell::{Cell, RefCell};

use domain::{
    engine::Engine,
    events::{CameraState, Event},
    game::{Library, Match, Rulebook},
    service::CALLS,
    variants::Format,
};

use super::{Answer, CameraController, Reason, TouchController, TouchTargets, input::zoom_factor};
use crate::{
    ground::Grounds,
    headless::{NoFiles, NoLetters},
    maths::whole,
    show::{Device, Loupe, Panels, Rank, ScreenRect, Setting, Show, Surround},
    stage::{Point, PointerInput, Press, Rect, Size, Stage},
};

const SCREEN: Size = Size::new(1000.0, 800.0);
const TICK: f64 = 10.0;
const CLOSE: f64 = 1.346_870_057_685_088_8;

#[derive(Default)]
struct Hud {
    panels: RefCell<Vec<ScreenRect>>,
    buzzes: RefCell<Vec<u32>>,
    loupe: Cell<Option<Loupe>>,
}

impl Surround for Hud {
    fn panels(&self, _board: Size, _panels: Panels) -> Option<Vec<ScreenRect>> {
        Some(self.panels.borrow().clone())
    }

    fn buzz(&self, ms: u32) {
        self.buzzes.borrow_mut().push(ms);
    }

    fn frame_loupe(&self, loupe: Option<Loupe>) {
        self.loupe.set(loupe);
    }
}

struct Rig {
    show: Show,
    camera: Rc<CameraController>,
    hud: Rc<Hud>,
    moves: Rc<Cell<usize>>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Pace {
    Sudden,
    Gliding,
}

struct Look {
    zoom: f64,
    is_phone: bool,
    pace: Pace,
}

const DESK: Look = Look {
    zoom: 1.0,
    is_phone: false,
    pace: Pace::Sudden,
};

fn at(x: f64, y: f64) -> Point {
    Point::new(x, y)
}

fn column(ys: &[f64]) -> Vec<Point> {
    ys.iter().map(|y| at(500.0, *y)).collect()
}

fn row(y: f64, xs: &[f64]) -> Vec<Point> {
    xs.iter().map(|x| at(*x, y)).collect()
}

fn empty_show(device: Device) -> Show {
    let rulebook = Rulebook {
        calls: &CALLS,
        library: Arc::new(Library::default()),
    };
    let game = Match::blank(rulebook, Format::of(None, None), (vec![], vec![]));
    let stage = Stage::new(Rc::new(NoLetters), SCREEN);
    stage.camera().set_rounding(false);
    let show = Show::new(Setting {
        stage,
        engine: Engine::new(game),
        files: Rc::new(NoFiles),
        seed: 1,
    });
    show.set_device(device);
    show
}

impl Rig {
    fn new(look: &Look) -> Self {
        let show = empty_show(Device {
            has_reduced_motion: look.pace == Pace::Sudden,
            is_phone: look.is_phone,
            pixel_ratio: 1.0,
        });
        let hud = Rc::new(Hud::default());
        show.set_surround(Rc::<Hud>::clone(&hud));
        let wide = Size::new(20_000.0, 20_000.0);
        let camera = CameraController::new(
            &show,
            Grounds {
                world: Rect::new(at(-10_000.0, -10_000.0), wide),
                corners: [(0.0, 0.0), (1000.0, 0.0), (0.0, 750.0), (1000.0, 750.0)]
                    .map(|(x, y)| at(x, y)),
                ..Grounds::default()
            },
        );
        show.stage().camera().set_zoom(look.zoom);
        show.stage().camera().centre_on(at(500.0, 400.0));
        let moves = Rc::new(Cell::new(0));
        let count = Rc::clone(&moves);
        show.listen(Rank::Pad, move |event| {
            if let Event::CameraStateChanged(change) = event {
                let is_move = change.state == CameraState::Active;
                count.set(count.get() + usize::from(is_move));
            }
        });
        Self {
            show,
            camera,
            hud,
            moves,
        }
    }

    fn show_panels(&self, panels: &[ScreenRect]) {
        self.hud.panels.replace(panels.to_vec());
        self.camera.refresh_framing(Reason::Hud);
    }

    fn centre(&self) -> Point {
        self.show.stage().camera().midpoint()
    }

    fn zoom(&self) -> f64 {
        self.show.stage().camera().zoom()
    }

    fn pass(&self, ms: f64) {
        let end = self.show.playback().clock().now() + ms;
        while self.show.playback().clock().now() < end {
            self.show.step(TICK);
        }
    }

    fn arrive(&self) -> Point {
        self.pass(2000.0);
        self.centre()
    }

    fn state(&self) -> (Point, usize) {
        (self.centre(), self.moves.get())
    }
}

fn tray(top: f64) -> ScreenRect {
    ScreenRect {
        left: 0.0,
        top,
        right: SCREEN.width,
        bottom: SCREEN.height,
    }
}

fn top_panel(bottom: f64) -> ScreenRect {
    ScreenRect {
        bottom,
        ..tray(0.0)
    }
}

fn left_panel(right: f64) -> ScreenRect {
    ScreenRect { right, ..tray(0.0) }
}

fn side_panel(left: f64) -> ScreenRect {
    ScreenRect { left, ..tray(0.0) }
}

#[test]
fn the_camera_moves_only_as_far_as_a_block_needs() {
    let blocks = [
        (vec![], 1.0),
        (column(&[752.0]), 1.0),
        (column(&[563.75]), 2.0),
        (row(400.0, &[300.0, 200.0, 100.0]), 2.0),
        (column(&[300.0, 200.0, 150.0]), 2.0),
        (column(&[900.0, 400.0, 0.0]), 1.0),
    ];
    let found = blocks.map(|(squares, zoom)| {
        let rig = Rig::new(&Look { zoom, ..DESK });
        rig.camera.keep_points_in_view(squares);
        rig.state()
    });
    assert_eq!(
        found,
        [
            (at(500.0, 400.0), 0),
            (at(500.0, 449.0), 1),
            (at(500.0, 424.75), 1),
            (at(264.0, 400.0), 1),
            (at(500.0, 244.0), 1),
            (at(500.0, 597.0), 1),
        ]
    );
}

#[test]
fn a_block_is_cleared_from_under_the_dice_tray_once() {
    let rig = Rig::new(&DESK);
    rig.camera
        .keep_points_in_view(column(&[400.0, 450.0, 500.0]));
    rig.show_panels(&[tray(500.0)]);
    let opened = rig.state();
    rig.show_panels(&[tray(460.0)]);
    rig.show_panels(&[]);
    assert_eq!([opened, rig.state()], [(at(500.0, 497.0), 1); 2]);
    rig.camera
        .focus_points(row(300.0, &[500.0, 600.0, 700.0]), 700.0);
    assert_eq!(rig.moves.get(), 1, "the follow-up is in view");
    rig.camera.focus_points(row(300.0, &[900.0, 1000.0]), 700.0);
    assert_eq!(rig.state(), (at(622.0, 497.0), 2));
}

#[test]
fn a_running_move_goes_on_when_it_ends_clear_of_the_tray() {
    let rig = Rig::new(&Look {
        pace: Pace::Gliding,
        ..DESK
    });
    rig.camera
        .keep_points_in_view(column(&[400.0, 450.0, 500.0]));
    rig.show_panels(&[tray(500.0)]);
    rig.show_panels(&[tray(460.0)]);
    rig.camera.focus_points(column(&[400.0]), 700.0);
    rig.camera.keep_points_in_view(column(&[400.0]));
    assert_eq!((rig.moves.get(), rig.arrive()), (1, at(500.0, 497.0)));
    rig.camera
        .keep_points_in_view(column(&[400.0, 450.0, 500.0]));
    rig.show_panels(&[tray(400.0)]);
    assert_eq!((rig.moves.get(), rig.arrive()), (2, at(500.0, 597.0)));
}

#[test]
fn a_running_move_to_a_player_is_aimed_again_when_the_tray_opens() {
    let rig = Rig::new(&Look {
        pace: Pace::Gliding,
        ..DESK
    });
    rig.camera.focus_points(column(&[400.0]), 700.0);
    rig.show_panels(&[tray(792.0)]);
    rig.pass(100.0);
    rig.show_panels(&[tray(500.0)]);
    assert_eq!(rig.arrive(), at(500.0, 527.5));
}

#[test]
fn the_next_player_is_centred_only_when_far_or_hidden() {
    let wide = [137.0, 863.0];
    let found = [
        (vec![500.0], 64.0, 1.0),
        (vec![500.0], 40.0, 2.0),
        (wide.to_vec(), 64.0, 1.0),
    ]
    .map(|(from, by, zoom)| {
        let rig = Rig::new(&Look { zoom, ..DESK });
        rig.camera.focus_points(row(400.0, &from), 700.0);
        let next: Vec<f64> = from.iter().map(|x| x + by).collect();
        rig.camera.focus_points(row(400.0, &next), 700.0);
        rig.centre()
    });
    assert_eq!(
        found,
        [at(500.0, 377.5), at(540.0, 377.5), at(564.0, 377.5)]
    );
}

#[test]
fn panels_push_the_shot_aside_only_when_they_cover_it() {
    let rig = Rig::new(&DESK);
    rig.camera.focus_points(column(&[400.0]), 700.0);
    rig.camera.focus_points(column(&[460.0]), 700.0);
    let before = rig.centre();
    rig.show_panels(&[tray(500.0)]);
    let newest = rig.centre();
    let rig = Rig::new(&DESK);
    rig.camera
        .focus_points(column(&[400.0, 450.0, 500.0]), 700.0);
    rig.show_panels(&[tray(470.0)]);
    let reach_hidden = rig.centre();
    let rig = Rig::new(&DESK);
    rig.camera
        .focus_points(row(400.0, &[500.0, 600.0, 700.0]), 700.0);
    rig.show_panels(&[side_panel(650.0)]);
    assert_eq!(
        [before, newest, reach_hidden, rig.centre()],
        [
            at(500.0, 377.5),
            at(500.0, 457.0),
            at(500.0, 427.5),
            at(672.0, 377.5)
        ]
    );
}

#[test]
fn a_new_size_of_the_window_centres_the_shot_again() {
    let rig = Rig::new(&DESK);
    rig.hud.panels.replace(vec![side_panel(650.0)]);
    rig.camera
        .focus_points(row(400.0, &[500.0, 600.0, 700.0]), 700.0);
    let beside = rig.centre();
    rig.show_panels(&[]);
    let closed = rig.centre();
    rig.show.stage().resize(Size::new(1000.0, 802.0));
    rig.pass(TICK);
    assert_eq!(
        [beside, closed, rig.centre()],
        [at(775.0, 377.5), at(775.0, 377.5), at(600.0, 377.5)]
    );
}

#[test]
fn a_phone_stays_until_the_tray_hides_the_player() {
    let rig = Rig::new(&Look {
        zoom: 0.5,
        is_phone: true,
        ..DESK
    });
    rig.camera.focus_points(column(&[400.0]), 700.0);
    rig.camera.focus_points(row(400.0, &[700.0]), 700.0);
    let stayed = rig.centre();
    rig.show_panels(&[tray(400.0)]);
    assert_eq!([stayed, rig.centre()], [at(500.0, 377.5), at(700.0, 777.5)]);
}

#[test]
fn a_phone_slides_the_overview_clear_of_a_panel_and_back() {
    let rig = Rig::new(&Look {
        is_phone: true,
        ..DESK
    });
    rig.camera.overview(700.0);
    let opened = rig.centre().y;
    let slid = [vec![tray(760.0)], vec![tray(700.0)], vec![]].map(|panels| {
        rig.show_panels(&panels);
        format!("{:.0}", (rig.centre().y - opened).abs() * rig.zoom())
    });
    assert_eq!(slid, ["0", "50", "0"]);
}

#[test]
fn a_block_wins_from_the_coach_and_the_next_pan_wins_from_the_tray() {
    let rig = Rig::new(&DESK);
    rig.camera.pan_by(at(0.0, 300.0));
    rig.camera.focus_points(column(&[400.0]), 700.0);
    let ignored = rig.centre();
    rig.camera
        .keep_points_in_view(column(&[400.0, 450.0, 500.0]));
    let block = rig.centre();
    rig.camera.pan_by(at(0.0, 300.0));
    rig.show_panels(&[tray(300.0)]);
    assert_eq!(
        [ignored, block, rig.centre()],
        [at(500.0, 100.0), at(500.0, 197.0), at(500.0, -103.0)]
    );
}

#[test]
fn a_followed_ball_is_shifted_only_from_under_a_panel() {
    let panels = [
        tray(500.0),
        tray(400.0),
        side_panel(500.0),
        left_panel(500.0),
        top_panel(400.0),
    ];
    let found = panels.map(|panel| {
        let rig = Rig::new(&DESK);
        let stage = rig.show.stage();
        rig.camera.follow(stage.container(stage.world()));
        rig.show_panels(&[panel]);
        rig.pass(1000.0 / 60.0);
        assert!(stage.frame().is_some());
        rig.centre()
    });
    assert_eq!(
        found,
        [
            at(0.0, 0.0),
            at(0.0, 200.0),
            at(250.0, 0.0),
            at(-250.0, 0.0),
            at(0.0, -200.0),
        ]
    );
}

#[test]
fn the_pad_holds_a_close_up_that_the_match_leaves_alone() {
    let rig = Rig::new(&Look { zoom: 0.6, ..DESK });
    assert_eq!(
        pad_hold_result(&rig),
        ((at(2000.0, 1500.0), "1.000000".to_string()), 0, 1)
    );
    assert_match_frames_again(&rig);
}

fn pad_hold_result(rig: &Rig) -> ((Point, String), usize, usize) {
    let camera = &rig.camera;
    let close = |zoom: f64| format!("{:.6}", rig.zoom() / zoom);
    camera.hold_close();
    camera.track_cursor(at(2000.0, 1500.0));
    let first = (rig.centre(), close(CLOSE));
    camera.track_cursor(at(2050.0, 1525.0));
    let near = rig.moves.get();
    camera.track_cursor(at(2500.0, 1525.0));
    (first, near, rig.moves.get())
}

fn assert_match_frames_again(rig: &Rig) {
    let camera = &rig.camera;
    let close = |zoom: f64| format!("{:.6}", rig.zoom() / zoom);
    camera.fit_points(&[at(100.0, 100.0), at(3000.0, 2000.0)], 420.0);
    camera.overview(700.0);
    let framed = close(CLOSE);
    camera.zoom_on(at(500.0, 400.0), 1.5);
    camera.release();
    camera.track_cursor(at(2500.0, 2400.0));
    let chosen = close(CLOSE * 1.5);
    camera.let_go_of_zoom();
    camera.fit_points(&[at(0.0, 0.0), at(3000.0, 2000.0)], 420.0);
    assert_eq!([framed, chosen], ["1.000000", "1.000000"]);
    assert!(rig.zoom() < 0.4, "the match frames its own shots again");
}

#[test]
fn a_new_turn_shows_everybody_first_and_then_the_next_team() {
    let rig = Rig::new(&Look {
        pace: Pace::Gliding,
        ..DESK
    });
    let squares = |x: i32| {
        vec![
            domain::square::Square::of(x, 2),
            domain::square::Square::of(x, 8),
        ]
    };
    let next = squares(15);
    rig.camera
        .handoff(&[squares(2), next.clone()].concat(), &next);
    rig.pass(1200.0);
    let everybody = rig.centre();
    let last = rig.arrive();
    rig.camera.fit_squares(&next, 420.0);
    assert_ne!(everybody, last);
    assert_eq!(rig.arrive(), last);
}

#[test]
fn keys_and_the_right_button_pan_and_the_wheel_zooms_on_the_pointer() {
    assert_eq!(keyboard_panning(), ["-900 0", "0 900", "636 -636", "0 0"]);
    assert_pointer_wheel_zoom();
}

fn keyboard_panning() -> [String; 4] {
    [vec!["arrowleft"], vec!["s"], vec!["w", "d"], vec!["a", "d"]].map(|keys| {
        let rig = Rig::new(&DESK);
        rig.show.stage().set_speed(0.0);
        for key in &keys {
            rig.show.hold_key(key);
        }
        assert!(!rig.show.is_resting());
        rig.pass(1000.0);
        let centre = rig.centre();
        rig.show.let_go_of_keys();
        rig.pass(100.0);
        assert_eq!(centre, rig.centre());
        format!("{:.0} {:.0}", centre.x - 500.0, centre.y - 400.0)
    })
}

fn assert_pointer_wheel_zoom() {
    let rig = Rig::new(&DESK);
    let mouse = |press: Press, at: Point, buttons: u16| {
        rig.show.touch(&PointerInput {
            id: 0,
            press,
            at,
            buttons,
            is_touch: false,
        });
    };
    let corner = at(200.0, 100.0);
    let under = rig.show.stage().camera().world_point(corner);
    mouse(Press::Move, corner, 0);
    mouse(Press::Wheel(at(0.0, -900.0)), corner, 0);
    let after = rig.show.stage().camera().world_point(corner);
    assert_eq!(
        format!("{:.6} {:.3} {:.3}", rig.zoom(), after.x, after.y),
        format!("1.221403 {:.3} {:.3}", under.x, under.y)
    );
    let before = rig.centre();
    mouse(Press::Move, at(260.0, 100.0), 2);
    let moved = (before.x - rig.centre().x) * rig.zoom();
    assert_eq!(format!("{moved:.3}"), "60.000");
    assert_eq!(format!("{:.9}", zoom_factor(100.0)), "0.904837418");
}

fn after_zooming_in_and_out(from: Point) -> [i64; 2] {
    let rig = Rig::new(&DESK);
    let camera = rig.show.stage().camera();
    camera.set_rounding(true);
    camera.centre_on(from);
    rig.pass(100.0);
    let before = rig.centre();
    let hand = [at(200.0, 100.0), at(203.0, 98.0)];
    for turn in 0..60 {
        let factor = zoom_factor(if turn % 6 < 3 { 150.0 } else { -150.0 });
        rig.camera.zoom_at(hand[turn % 2], factor);
        rig.pass(TICK);
    }
    let after = rig.centre();
    [after.x - before.x, after.y - before.y].map(|drift| whole(drift.abs()).into())
}

#[test]
fn quick_zooming_in_and_out_leaves_the_camera_where_it_was() {
    for from in [at(500.0, 400.0), at(-9500.0, -9600.0)] {
        let drift = after_zooming_in_and_out(from);
        assert!(drift.iter().all(|drift| *drift <= 1), "{drift:?}");
    }
}

#[derive(Default)]
struct Diary {
    lines: RefCell<Vec<String>>,
}

struct Targets {
    diary: Rc<Diary>,
    taken: Answer,
}

impl Targets {
    fn note(&self, word: &str, at: Point) {
        let line = format!("{word} {:.0} {:.0}", at.x, at.y);
        self.diary.lines.borrow_mut().push(line);
    }
}

impl TouchTargets for Targets {
    fn tap(&self, at: Point) {
        self.note("tap", at);
    }

    fn fit_all(&self, at: Point) -> Answer {
        self.note("fit", at);
        self.taken
    }

    fn show_card(&self, at: Point) -> Answer {
        self.note("card", at);
        self.taken
    }

    fn start_route(&self, at: Point) -> Answer {
        self.note("start", at);
        self.taken
    }

    fn route_to(&self, at: Point) {
        self.note("route", at);
    }
}

fn touched(taken: Answer) -> (Rig, Rc<Diary>) {
    let rig = Rig::new(&DESK);
    let diary = Rc::new(Diary::default());
    let targets = Targets {
        diary: Rc::clone(&diary),
        taken,
    };
    TouchController::install(&rig.show, &rig.camera, targets);
    (rig, diary)
}

fn finger(rig: &Rig, id: u32) -> impl Fn(Press, f64, f64) {
    move |press, x, y| {
        rig.show.touch(&PointerInput {
            id,
            press,
            at: at(x, y),
            buttons: u16::from(press != Press::Up),
            is_touch: true,
        });
    }
}

#[test]
fn taps_long_presses_and_routes_reach_the_match() {
    let (rig, diary) = touched(Answer::Taken);
    let finger = finger(&rig, 1);
    make_taps(&rig, &finger);
    let loupe = hold_and_route(&rig, &finger);
    assert_eq!(
        *diary.lines.borrow(),
        [
            "tap 100 300",
            "fit 110 300",
            "tap 110 300",
            "card 200 300",
            "start 300 300",
            "route 320 300",
        ]
    );
    assert_touch_visual_result(&rig, loupe);
}

fn tap(finger: &impl Fn(Press, f64, f64), x: f64) {
    finger(Press::Down, x, 300.0);
    finger(Press::Up, x, 300.0);
}

fn make_taps(rig: &Rig, finger: &impl Fn(Press, f64, f64)) {
    tap(finger, 100.0);
    rig.pass(200.0);
    tap(finger, 110.0);
    rig.pass(400.0);
    tap(finger, 110.0);
    rig.pass(400.0);
}

fn hold_and_route(rig: &Rig, finger: &impl Fn(Press, f64, f64)) -> Option<Loupe> {
    finger(Press::Down, 200.0, 300.0);
    rig.pass(460.0);
    finger(Press::Up, 200.0, 300.0);
    finger(Press::Down, 300.0, 300.0);
    finger(Press::Move, 305.0, 300.0);
    finger(Press::Move, 320.0, 300.0);
    let loupe = rig.hud.loupe.get();
    finger(Press::Up, 320.0, 300.0);
    loupe
}

fn assert_touch_visual_result(rig: &Rig, loupe: Option<Loupe>) {
    assert_eq!(*rig.hud.buzzes.borrow(), [15]);
    assert_eq!(loupe.map(|loupe| loupe.corner), Some(at(262.0, 132.0)));
    assert_eq!(rig.hud.loupe.get(), None);
}

#[test]
fn one_finger_pans_and_two_fingers_zoom_around_their_middle() {
    let (rig, diary) = touched(Answer::Declined);
    let (one, two) = (finger(&rig, 1), finger(&rig, 2));
    one(Press::Down, 500.0, 400.0);
    one(Press::Move, 520.0, 430.0);
    assert_eq!(rig.centre(), at(480.0, 370.0));
    two(Press::Down, 620.0, 430.0);
    let camera = rig.show.stage().camera();
    let under = camera.world_point(at(570.0, 430.0));
    two(Press::Move, 720.0, 430.0);
    let after = camera.world_point(at(620.0, 430.0));
    assert_eq!(
        format!("{:.3} {:.3} {:.3}", rig.zoom(), after.x, after.y),
        format!("2.000 {:.3} {:.3}", under.x, under.y)
    );
    two(Press::Up, 720.0, 430.0);
    one(Press::Up, 520.0, 430.0);
    assert_eq!(*diary.lines.borrow(), ["start 500 400"]);
}
