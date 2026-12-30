use alloc::{
    format,
    rc::Rc,
    string::{String, ToString as _},
    vec,
    vec::Vec,
};
use core::cell::RefCell;

use super::{
    ContactKind, DrawCall, Ease, FLOATS_PER_VERTEX, Filter, Flip, Font, FontHeight, Fonts, Frame,
    FrameInfo, Glide, HitArea, Node, Point, PointerInput, Press, Prop, Rect, Repeat, Size, Stage,
    TextStyle, TextureInfo, Tween,
};
use crate::tasks::{Moment, Stopped};

const TICK: f64 = 10.0;

struct WideLetters;

impl Fonts for WideLetters {
    fn height(&self, font: &Font) -> FontHeight {
        FontHeight {
            ascent: font.size,
            descent: 4.0,
        }
    }

    fn width(&self, font: &Font, text: &str) -> f64 {
        text.chars().map(|_| font.size / 2.0).sum()
    }
}

type Diary = Rc<RefCell<Vec<String>>>;

fn stage() -> Stage {
    let stage = Stage::new(Rc::new(WideLetters), Size::new(400.0, 300.0));
    stage.camera().set_rounding(false);
    stage
}

fn note(diary: &Diary, words: impl Into<String>) {
    diary.borrow_mut().push(words.into());
}

fn seen_x(stage: &Stage, node: Node, ticks: usize) -> Vec<String> {
    (0..ticks)
        .map(|_| {
            stage.step(TICK);
            format!("{:.1}", stage.position(node).x)
        })
        .collect()
}

fn corners(frame: &Frame) -> Vec<String> {
    frame
        .vertices
        .chunks(FLOATS_PER_VERTEX)
        .map(|vertex| {
            format!(
                "{:.2} {:.2} {:.3} {:.3}",
                vertex[0], vertex[1], vertex[2], vertex[3]
            )
        })
        .collect()
}

fn picture(stage: &Stage) -> TextureInfo {
    let page = stage.new_page((100, 50), Filter::Linear);
    TextureInfo {
        pages: vec![page],
        frames: vec![FrameInfo {
            offset: Point::new(4.0, 2.0),
            size: Size::new(40.0, 20.0),
            ..FrameInfo::whole(
                "stand",
                Rect::new(Point::new(10.0, 5.0), Size::new(20.0, 10.0)),
            )
        }],
    }
}

#[test]
fn a_tween_places_its_start_first_and_moves_one_step_later() {
    let stage = stage();
    let node = stage.container(stage.world());
    stage.set_position(node, 100.0, 0.0);
    let slide = Tween::of(node).to(Prop::X, 140.0).duration(40.0);
    let playing = stage.tween(slide);
    assert_eq!(
        seen_x(&stage, node, 6),
        ["100.0", "110.0", "120.0", "130.0", "140.0", "140.0"]
    );
    assert!(!playing.is_running());
}

#[test]
fn a_tween_waits_goes_back_and_starts_again() {
    let stage = stage();
    let node = stage.container(stage.world());
    let swing = Tween::of(node)
        .from_to(Prop::X, 5.0, 25.0)
        .duration(20.0)
        .delay(20.0)
        .yoyo()
        .repeat(Repeat::Times(1));
    let playing = stage.tween(swing);
    assert_eq!(
        seen_x(&stage, node, 12),
        [
            "0.0", "0.0", "5.0", "15.0", "25.0", "15.0", "5.0", "15.0", "25.0", "15.0", "5.0",
            "5.0"
        ]
    );
    assert!(!playing.is_running());
}

#[test]
fn a_held_tween_stays_at_its_end_and_speed_slows_everything() {
    let stage = stage();
    let node = stage.container(stage.world());
    let hold = Tween::of(node)
        .to(Prop::X, 10.0)
        .duration(10.0)
        .hold(30.0)
        .yoyo();
    stage.tween(hold);
    assert_eq!(
        seen_x(&stage, node, 7),
        ["0.0", "10.0", "10.0", "10.0", "10.0", "0.0", "0.0"]
    );
    stage.set_speed(0.5);
    stage.tween(Tween::of(node).to(Prop::X, 10.0).duration(20.0));
    assert_eq!(seen_x(&stage, node, 4), ["0.0", "2.5", "5.0", "7.5"]);
}

#[test]
fn a_chain_plays_its_tweens_one_after_the_other() {
    let stage = stage();
    let diary = Diary::default();
    let node = stage.container(stage.world());
    let part = |to: f64, name: &'static str| {
        let (start, end) = (Rc::clone(&diary), Rc::clone(&diary));
        Tween::of(node)
            .to(Prop::X, to)
            .duration(20.0)
            .on_start(move || note(&start, format!("{name} starts")))
            .on_complete(move || note(&end, format!("{name} ends")))
    };
    let playing = stage.chain(vec![part(10.0, "first"), part(30.0, "second")]);
    assert_eq!(
        seen_x(&stage, node, 6),
        ["0.0", "5.0", "10.0", "10.0", "20.0", "30.0"]
    );
    assert!(!playing.is_running());
    assert_eq!(
        *diary.borrow(),
        ["first starts", "first ends", "second starts", "second ends"]
    );
}

#[test]
fn uneven_frames_give_the_places_phaser_gives() {
    let stage = stage();
    let node = stage.container(stage.world());
    let swing = Tween::of(node)
        .from_to(Prop::X, 3.0, 103.0)
        .duration(45.0)
        .delay(30.0)
        .hold(12.0)
        .yoyo()
        .repeat(Repeat::Times(1))
        .ease(Ease::BackOut);
    stage.tween(swing);
    let frames = [16.7, 16.6, 33.4, 8.3, 16.7, 16.7, 20.0, 11.0];
    let seen: Vec<String> = frames
        .into_iter()
        .chain([16.7; 10])
        .map(|delta| {
            stage.step(delta);
            format!("{:.1}", stage.position(node).x)
        })
        .collect();
    assert_eq!(
        seen,
        [
            "0.0", "0.0", "3.0", "69.6", "112.9", "103.8", "103.0", "103.0", "103.0", "112.6",
            "86.3", "3.0", "111.2", "105.7", "103.0", "103.0", "112.6", "86.3"
        ]
    );
}

#[test]
fn a_counter_reports_each_step_and_a_stopped_one_says_so() {
    let stage = stage();
    let diary = Diary::default();
    let counts = Rc::clone(&diary);
    let playing = stage.tween(
        Tween::count(0.0, 8.0)
            .duration(40.0)
            .ease(Ease::QuadIn)
            .on_update(move |value| note(&counts, format!("{value}"))),
    );
    let ends = Rc::clone(&diary);
    let waiting = playing.clone();
    stage.spawn(async move {
        let end = waiting.await;
        note(
            &ends,
            if end == Err(Stopped) {
                "stopped"
            } else {
                "done"
            },
        );
    });
    stage.step(TICK);
    stage.step(TICK);
    stage.step(TICK);
    playing.stop();
    stage.step(TICK);
    stage.step(TICK);
    assert_eq!(*diary.borrow(), ["0.5", "2", "stopped"]);
}

#[test]
fn killed_tweens_end_a_task_and_tweens_of_destroyed_nodes_keep_their_time() {
    let stage = stage();
    let diary = Diary::default();
    let walk = |name: &'static str| {
        let node = stage.container(stage.world());
        let (stage_in_task, diary) = (stage.clone(), Rc::clone(&diary));
        stage.spawn(async move {
            let slide = Tween::of(node).to(Prop::X, 50.0).duration(20.0);
            stage_in_task.tween(slide).await?;
            note(&diary, format!("{name} arrived at {}", stage_in_task.now()));
            Ok(())
        });
        node
    };
    let (killed, destroyed) = (walk("killed"), walk("destroyed"));
    stage.step(TICK);
    stage.kill_tweens_of(killed);
    stage.destroy(destroyed);
    for _ in 0..5 {
        stage.step(TICK);
    }
    assert_eq!(*diary.borrow(), ["destroyed arrived at 30"]);
    assert!(!stage.is_alive(destroyed));
}

#[test]
fn a_task_wakes_the_tasks_that_wait_for_its_moment_in_the_same_step() {
    let stage = stage();
    let diary = Diary::default();
    let landed = Moment::new();
    let (ball, log, moment) = (stage.clone(), Rc::clone(&diary), landed.clone());
    stage.spawn(async move {
        note(&log, "thrown");
        ball.wait(25.0).await;
        note(&log, format!("landed at {}", ball.now()));
        moment.fire();
    });
    let log = Rc::clone(&diary);
    stage.spawn(async move {
        landed.await;
        note(&log, "caught");
    });
    for _ in 0..3 {
        stage.step(TICK);
    }
    assert_eq!(*diary.borrow(), ["thrown", "landed at 30", "caught"]);
}

#[test]
fn a_task_ends_with_the_node_it_belongs_to() {
    let stage = stage();
    let diary = Diary::default();
    let node = stage.container(stage.world());
    let (clock, log) = (stage.clone(), Rc::clone(&diary));
    let breath = stage.spawn_for(node, async move {
        loop {
            clock.wait(TICK).await;
            note(&log, "breathes");
        }
    });
    assert_eq!(seen_x(&stage, node, 2), ["0.0", "0.0"]);
    stage.destroy(node);
    assert!(breath.has_ended());
    seen_x(&stage, node, 2);
    assert_eq!(*diary.borrow(), ["breathes", "breathes"]);
}

#[test]
fn timers_repeat_until_they_are_stopped() {
    let stage = stage();
    let diary = Diary::default();
    let (once, often) = (Rc::clone(&diary), Rc::clone(&diary));
    stage.after(15.0, move || note(&once, "once"));
    let beat = stage.every(TICK, move || note(&often, "tick"));
    stage.step(TICK);
    stage.step(TICK);
    beat.stop();
    stage.step(TICK);
    assert_eq!(*diary.borrow(), ["tick", "once", "tick"]);
}

#[test]
fn a_sprite_in_a_turned_container_lands_where_phaser_puts_it() {
    let stage = stage();
    let texture = stage.add_texture("player", picture(&stage));
    let holder = stage.container(stage.world());
    stage.set_position(holder, 200.0, 100.0);
    stage.set_angle(holder, 90.0);
    let sprite = stage.sprite(holder, texture, "stand");
    stage.set_position(sprite, 10.0, 0.0);
    stage.set_scale(sprite, 2.0);
    let frame = stage.frame().unwrap();
    assert_eq!(
        corners(&frame),
        [
            "216.00 78.00 0.100 0.100",
            "196.00 78.00 0.100 0.300",
            "196.00 118.00 0.300 0.300",
            "216.00 78.00 0.100 0.100",
            "196.00 118.00 0.300 0.300",
            "216.00 118.00 0.300 0.100",
        ]
    );
    stage.set_flip_x(sprite, Flip::Mirrored);
    stage.set_angle(holder, 0.0);
    let frame = stage.frame().unwrap();
    assert_eq!(corners(&frame)[0], "242.00 84.00 0.100 0.100");
    assert_eq!(corners(&frame)[2], "202.00 104.00 0.300 0.300");
}

#[test]
fn a_fitted_stadium_uses_the_same_vertex_positions_as_phaser() {
    let stage = Stage::new(Rc::new(WideLetters), Size::new(1280.0, 720.0));
    let camera = stage.camera();
    camera.set_zoom(0.568_661_915_758_157_7);
    let corner = Point::new(-1351.145, -1115.12);
    camera.set_pixel_origin(corner);
    camera.centre_on(Point::new(222.0, 264.0));
    let page = stage.new_page((3171, 2226), Filter::Nearest);
    let texture = stage.add_texture("stadium", TextureInfo::image(page));
    let holder = stage.container(stage.world());
    stage.set_position(holder, corner.x, corner.y);
    let image = stage.image(holder, texture);
    stage.set_origin(image, 0.0, 0.0);
    stage.step(TICK);
    let frame = stage.frame().unwrap();
    let positions: Vec<_> = frame
        .vertices
        .as_chunks::<FLOATS_PER_VERTEX>()
        .0
        .iter()
        .take(3)
        .map(|v| format!("{:.5} {:.5}", v[0], v[1]))
        .collect();
    assert_eq!(
        positions,
        [
            "-254.50522 -424.18478",
            "-254.50522 841.65668",
            "1548.72180 841.65668"
        ]
    );
}

#[test]
fn a_world_label_snaps_to_stadium_pixels_and_a_child_label_to_local_pixels() {
    let stage = stage();
    let camera = stage.camera();
    camera.set_rounding(true);
    camera.set_pixel_origin(Point::new(-100.25, -20.25));
    camera.set_zoom(0.5);
    let title = stage.text(stage.world(), "Crew", &TextStyle::default());
    let holder = stage.container(stage.world());
    let child = stage.text(holder, "Coach", &TextStyle::default());
    for label in [title, child] {
        stage.set_position(label, 200.8, 150.8);
    }
    stage.step(TICK);
    let vertices = corners(&stage.frame().unwrap());
    assert_eq!(vertices[0], "200.50 150.50 0.000 0.000");
    assert_eq!(vertices[6], "200.12 150.12 0.000 0.000");
}

#[test]
fn flattening_an_odd_sized_image_keeps_its_texels_on_whole_pixels() {
    let stage = stage();
    let page = stage.new_page((3171, 2225), Filter::Nearest);
    let texture = stage.add_texture("ground", TextureInfo::image(page));
    let root = stage.container(stage.world());
    let image = stage.image(root, texture);
    stage.set_origin(image, 0.0, 0.0);
    stage.set_position(image, -1351.0, -1115.0);
    let area = Rect::new(Point::new(-1351.0, -1115.0), Size::new(3171.0, 2225.0));
    let (flattened, _) = stage.flatten(root, area);
    let layers = stage.take_flattenings();
    assert_eq!(layers[0].page, flattened);
    let vertices = corners(&layers[0].frame);
    assert_eq!(vertices[0], "0.00 0.00 0.000 0.000");
    assert_eq!(vertices[2], "3171.00 2225.00 1.000 1.000");
}

#[test]
fn colors_are_multiplied_by_the_alpha_of_every_parent() {
    let stage = stage();
    let texture = stage.add_texture("player", picture(&stage));
    let holder = stage.container(stage.world());
    stage.set_position(holder, 100.0, 100.0);
    stage.set_alpha(holder, 0.5);
    let sprite = stage.sprite(holder, texture, "stand");
    stage.set_tint(sprite, 0x00ff_8000);
    stage.set_alpha(sprite, 0.5);
    let frame = stage.frame().unwrap();
    let tint: Vec<String> = frame.vertices[4..9]
        .iter()
        .map(|part| format!("{part:.4}"))
        .collect();
    assert_eq!(tint, ["0.2471", "0.1240", "0.0000", "0.2471", "0.0000"]);
}

#[test]
fn shapes_and_sprites_of_one_texture_share_a_draw_call() {
    let stage = stage();
    let players = stage.add_texture("player", picture(&stage));
    let others = stage.add_texture("other", picture(&stage));
    let place = |node: Node| stage.set_position(node, 50.0, 50.0);
    let shade = stage.rectangle(stage.world(), Size::new(10.0, 10.0));
    stage.set_fill_style(shade, 0, 0.4);
    place(shade);
    place(stage.sprite(stage.world(), players, "stand"));
    place(stage.sprite(stage.world(), players, "stand"));
    let last = stage.sprite(stage.world(), others, "stand");
    place(last);
    let counts = |frame: &Frame| -> Vec<(usize, usize)> {
        let part = |call: &DrawCall| (call.first, call.count);
        frame.calls.iter().map(part).collect()
    };
    assert_eq!(counts(&stage.frame().unwrap()), [(0, 18), (18, 6)]);
    stage.set_depth(last, -1.0);
    assert_eq!(counts(&stage.frame().unwrap()), [(0, 12), (12, 12)]);
}

#[test]
fn a_frame_is_drawn_only_when_something_visible_changed() {
    let stage = stage();
    let dot = stage.circle(stage.world(), 10.0);
    stage.set_fill_style(dot, 0x00ff_0000, 1.0);
    stage.set_position(dot, 50.0, 50.0);
    let hidden = stage.circle(stage.world(), 10.0);
    stage.set_visible(hidden, false);
    assert!(stage.frame().is_some());
    stage.step(TICK);
    assert!(stage.frame().is_none(), "nothing moved");
    stage.set_position(dot, 50.0, 50.0);
    stage.set_position(hidden, 70.0, 70.0);
    assert!(stage.frame().is_none(), "nothing visible moved");
    stage.set_position(dot, 51.0, 50.0);
    assert!(stage.frame().is_some(), "the dot moved");
    stage.redraw();
    assert!(stage.frame().is_some(), "the page asked for it");
}

#[test]
fn a_point_on_the_screen_leads_to_the_same_point_in_the_world() {
    let stage = stage();
    let camera = stage.camera();
    camera.set_zoom(2.5);
    camera.centre_on(Point::new(1000.0, 600.0));
    let middle = camera.world_point(Point::new(200.0, 150.0));
    assert_eq!(
        (middle.x.to_string(), middle.y.to_string()),
        ("1000".into(), "600".into())
    );
    let at = camera.world_point(Point::new(300.0, 50.0));
    assert_eq!(
        (at.x.to_string(), at.y.to_string()),
        ("1040".into(), "560".into())
    );
    let mark = stage.rectangle(stage.world(), Size::new(4.0, 4.0));
    stage.set_fill_style(mark, 0, 1.0);
    stage.set_origin(mark, 0.0, 0.0);
    stage.set_position(mark, at.x, at.y);
    assert_eq!(
        corners(&stage.frame().unwrap())[0],
        "300.00 50.00 0.000 0.000"
    );
}

#[test]
fn a_camera_glides_stays_in_its_bounds_and_follows() {
    let stage = stage();
    let camera = stage.camera();
    camera.set_bounds(Rect::new(Point::default(), Size::new(1000.0, 300.0)));
    let glide = Glide {
        duration: 40.0,
        ease: Ease::Linear,
    };
    camera.pan(Point::new(900.0, 150.0), glide);
    let seen: Vec<String> = (0..5)
        .map(|_| {
            stage.step(TICK);
            format!("{:.1}", camera.midpoint().x)
        })
        .collect();
    assert_eq!(seen, ["350.0", "500.0", "650.0", "800.0", "800.0"]);
    let runner = stage.container(stage.world());
    stage.set_position(runner, 500.0, 150.0);
    camera.follow(runner, 0.1);
    stage.set_position(runner, 600.0, 150.0);
    stage.step(1000.0 / 60.0);
    assert!(stage.frame().is_some());
    assert_eq!(format!("{:.1}", camera.midpoint().x), "510.0");
}

fn handle(stage: &Stage) -> Node {
    let node = stage.container(stage.world());
    let area = Rect::new(Point::new(-20.0, -20.0), Size::new(40.0, 40.0));
    stage.set_position(node, 100.0, 100.0);
    stage.set_hit_area(node, HitArea::Rect(area));
    stage.set_draggable(node);
    node
}

#[test]
fn the_highest_node_under_a_finger_answers() {
    let stage = stage();
    let (low, high) = (handle(&stage), handle(&stage));
    let tile = stage.container(stage.world());
    stage.set_position(tile, 300.0, 100.0);
    stage.set_hit_area(
        tile,
        HitArea::Diamond(Rect::new(Point::new(-40.0, -20.0), Size::new(80.0, 40.0))),
    );
    let hit = |x: f64, y: f64| stage.hit_test(Point::new(x, y));
    assert_eq!(hit(105.0, 95.0), Some(high));
    stage.set_depth(low, 5.0);
    assert_eq!(hit(105.0, 95.0), Some(low));
    stage.set_visible(low, false);
    assert_eq!(hit(105.0, 95.0), Some(high));
    assert_eq!([hit(310.0, 105.0), hit(335.0, 118.0)], [Some(tile), None]);
}

#[test]
fn a_node_follows_the_finger_that_holds_it() {
    let stage = stage();
    let node = Some(handle(&stage));
    let press = |press: Press, x: f64| {
        let input = PointerInput {
            id: 0,
            press,
            at: Point::new(x, 100.0),
            buttons: 1,
            is_touch: false,
        };
        let contacts = stage.pointer(&input);
        let kinds = contacts.iter().map(|contact| (contact.kind, contact.node));
        kinds.collect::<Vec<_>>()
    };
    assert_eq!(
        press(Press::Down, 110.0),
        [
            (ContactKind::DragStart, node),
            (ContactKind::Down, node),
            (ContactKind::Down, None),
            (ContactKind::Over, node),
        ]
    );
    assert_eq!(
        press(Press::Move, 150.0),
        [
            (ContactKind::Drag(Point::new(140.0, 100.0)), node),
            (ContactKind::Move, None),
        ]
    );
}

#[test]
fn text_is_measured_like_phaser_and_asked_of_the_page() {
    let stage = stage();
    let style = TextStyle {
        padding: Size::new(5.0, 1.0),
        resolution: 2.0,
        ..TextStyle::default()
    };
    let text = stage.text(stage.world(), "D 3+", &style);
    assert_eq!(stage.size_of(text), Size::new(42.0, 22.0));
    let requests = stage.take_text_requests();
    let page = requests[0].page;
    assert_eq!((page.width, page.height), (84, 44));
    assert_eq!(requests[0].lines[0].at, Point::new(0.0, 16.0));
    stage.destroy(text);
    assert_eq!(stage.take_released_pages(), [page.id]);
}
