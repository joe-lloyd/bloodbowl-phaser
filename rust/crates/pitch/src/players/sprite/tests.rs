use alloc::{format, string::String, vec, vec::Vec};

use domain::{
    commands::{Command, Nothing},
    events::{
        DodgeStep, Event, PlayerKnockedDown, PlayerMoved, PlayerStepHeld, PlayerStepStarted,
        PushedBy, ThrowTeammateLanded,
    },
    game::Voice,
    ids::TeamId,
    square::Square,
    state::words::Status,
};

use super::PlayerSprite;
use crate::{
    playback::Pace,
    rig::{Art2d, Rig, player},
    show::Motion,
    stage::Point,
};

fn number(value: f64) -> String {
    let words = format!("{value:.1}");
    if words == "-0.0" { "0.0".into() } else { words }
}

fn seen(sprite: &PlayerSprite) -> String {
    let at = sprite.position();
    let pose = sprite.act.shown.get().map(crate::figures::Pose::name);
    let pose = pose.unwrap_or_default();
    format!("{pose} {} {}", number(at.x), number(at.y))
}

fn seen_in_the_air(sprite: &PlayerSprite) -> String {
    let (stage, figure) = (sprite.stage(), sprite.figure);
    let (at, tall) = (stage.position(figure), stage.scale(figure).y);
    let tilt = stage.rotation(figure).to_degrees();
    let (lift, tilt) = (number(-at.y), number(tilt));
    format!("{} lift {lift} tilt {tilt} tall {tall:.3}", seen(sprite))
}

fn square((x, y): (i8, i8)) -> Square {
    Square::new(x, y)
}

fn walk(from: (i8, i8), path: &[(i8, i8)]) -> PlayerMoved {
    PlayerMoved {
        player: player(0),
        from: square(from),
        to: square(path[path.len() - 1]),
        path: Some(path.iter().copied().map(square).collect()),
        follow_up: None,
        awaits_follow_up: None,
        pushed: None,
        ball_from: None,
        ball_path: None,
        thrown: None,
        jumped: None,
        dodge: None,
        spill: None,
        presentation_id: Some("move".into()),
    }
}

fn watch(rig: &Rig, (steps, tick): (usize, f64)) -> Vec<String> {
    let sprite = rig.players.sprite(player(0)).unwrap();
    rig.watch((steps, tick), || seen(&sprite))
}

#[test]
fn a_run_shows_thirty_frames_a_second_and_crosses_a_square_in_a_fifth_of_one() {
    let rig = Rig::new(&[(0, (5, 3))], Art2d::Whole);
    rig.put(0, ((7, 4), Status::Active));
    let run = walk((5, 3), &[(6, 3), (7, 4)]);
    rig.show.tell(&Event::PlayerMoved(run));
    assert_eq!(
        watch(&rig, (10, 50.0)),
        [
            "run/e/1 99.0 222.7",
            "run/e/3 111.4 228.9",
            "run/e/4 123.7 235.1",
            "run/e/6 136.1 241.3",
            "run/e/7 148.5 247.5",
            "run/se/9 148.5 247.5",
            "run/se/10 148.5 259.9",
            "run/se/12 148.5 272.2",
            "run/se/13 148.5 284.6",
            "idle/se/15 148.5 297.0",
        ]
    );
    assert_eq!(rig.told(), ["playerMoved", "shown move"]);
}

#[test]
fn a_jump_crouches_flies_over_the_square_and_lands() {
    let rig = Rig::new(&[(0, (5, 3))], Art2d::Whole);
    rig.put(0, ((7, 5), Status::Active));
    let jump = PlayerMoved {
        jumped: Some(true),
        ..walk((5, 3), &[(7, 5)])
    };
    rig.show.tell(&Event::PlayerMoved(jump));
    let sprite = rig.players.sprite(player(0)).unwrap();
    let lines = rig.watch((13, 60.0), || seen_in_the_air(&sprite));
    assert_eq!(
        lines[1..],
        [
            "idle/se/3 99.0 222.7 lift 0.0 tilt 0.0 tall 0.870",
            "run/se/3 99.0 222.7 lift 0.0 tilt 0.0 tall 1.000",
            "run/se/3 99.0 227.0 lift 12.9 tilt 1.6 tall 1.000",
            "run/se/3 99.0 239.1 lift 21.9 tilt 3.0 tall 1.000",
            "run/se/3 99.0 256.9 lift 26.9 tilt 3.8 tall 1.000",
            "run/se/3 99.0 277.4 lift 27.9 tilt 4.0 tall 1.000",
            "run/se/3 99.0 297.0 lift 24.9 tilt 3.5 tall 1.000",
            "run/se/3 99.0 312.3 lift 17.9 tilt 2.4 tall 1.000",
            "run/se/3 99.0 320.7 lift 7.0 tilt 0.8 tall 1.000",
            "idle/se/19 99.0 321.7 lift 0.0 tilt 0.0 tall 0.899",
            "idle/se/21 99.0 321.7 lift 0.0 tilt 0.0 tall 0.899",
            "idle/se/23 99.0 321.7 lift 0.0 tilt 0.0 tall 1.000",
        ]
    );
}

#[test]
fn a_push_starts_when_the_shoulder_lands_and_knocks_the_victim_over() {
    let rig = Rig::new(&[(0, (5, 3)), (1, (4, 3))], Art2d::Whole);
    rig.put(0, ((6, 3), Status::Prone));
    let shoulder = PushedBy {
        by: player(1),
        blocked: true,
    };
    let push = PlayerMoved {
        pushed: Some(shoulder),
        ..walk((5, 3), &[(6, 3)])
    };
    rig.show.tell(&Event::PlayerMoved(push));
    let blocker = rig.players.sprite(player(1)).unwrap();
    let origin = Point::new(0.0, 0.0);
    let lunge = rig.watch((9, 40.0), || {
        let reach = blocker.hand(origin).x / 49.497;
        let pose = blocker.act.shown.get().unwrap().name();
        format!("{pose} {reach:.3}")
    });
    assert_eq!(
        lunge[1..],
        [
            "barge/e/0 -0.033",
            "barge/e/1 -0.059",
            "barge/e/1 -0.076",
            "barge/e/2 -0.077",
            "barge/e/2 -0.016",
            "barge/e/3 0.127",
            "barge/e/3 0.351",
            "barge/e/4 0.420",
        ]
    );
    assert_eq!(rig.told(), ["playerMoved", "cue contact"]);
    let fall = watch(&rig, (17, 40.0));
    assert_eq!(
        [1, 2, 4, 6, 9, 10, 12, 16].map(|step| fall[step].as_str()),
        [
            "fall/w/1 108.0 227.2",
            "fall/w/2 116.0 231.2",
            "fall/w/3 129.2 237.8",
            "fall/w/5 138.7 242.6",
            "fall/w/7 146.8 246.6",
            "fall/w/8 147.9 247.2",
            "fall/w/11 148.5 247.5",
            "fall/w/15 148.5 247.5",
        ]
    );
    assert_eq!(rig.told(), ["cue land", "shown move"]);
}

fn failed_dodge(extras: Art2d) -> Vec<String> {
    let rig = Rig::new(&[(0, (5, 3)), (1, (5, 4))], extras);
    rig.put(0, ((6, 3), Status::Prone));
    let (marker, failed) = (player(1), true);
    let step = PlayerMoved {
        dodge: Some(DodgeStep { marker, failed }),
        ..walk((5, 3), &[(6, 3)])
    };
    rig.show.tell(&Event::PlayerMoved(step));
    let fallen = PlayerKnockedDown {
        player: player(0),
        spill: Some(true),
    };
    rig.show.tell(&Event::PlayerKnockedDown(fallen));
    let lines = watch(&rig, (15, 60.0));
    assert_eq!(rig.told()[2..], ["cue land", "shown move"]);
    lines
}

#[test]
fn a_failed_dodge_falls_past_the_marker_and_stays_down() {
    assert_eq!(
        failed_dodge(Art2d::Whole)[1..],
        [
            "run/e/1 99.8 223.1",
            "run/e/3 102.2 224.3",
            "run/e/4 106.1 226.3",
            "spill/ne/0 113.7 230.1",
            "spill/ne/1 121.2 233.8",
            "spill/ne/3 127.9 237.2",
            "spill/ne/4 133.9 240.2",
            "spill/ne/5 139.0 242.7",
            "spill/ne/6 143.2 244.9",
            "spill/ne/7 146.4 246.4",
            "spill/ne/7 148.3 247.4",
            "spill/ne/7 148.5 247.5",
            "spill/ne/7 148.5 247.5",
            "spill/ne/7 148.5 247.5",
        ]
    );
}

#[test]
fn a_body_without_the_spill_falls_with_its_own_frames() {
    let lines = failed_dodge(Art2d::WithoutExtras);
    assert_eq!(
        [3, 4, 6, 9, 12, 14].map(|step| lines[step].as_str()),
        [
            "run/e/4 106.1 226.3",
            "fall/sw/5 113.7 230.1",
            "fall/sw/9 127.9 237.2",
            "fall/sw/14 143.2 244.9",
            "fall/sw/15 148.5 247.5",
            "fall/sw/15 148.5 247.5",
        ]
    );
}

#[test]
fn a_second_move_waits_for_the_first_and_does_not_stop_the_run() {
    let rig = Rig::new(&[(0, (5, 3))], Art2d::Whole);
    rig.put(0, ((7, 3), Status::Active));
    let named = |id: &str, moved: PlayerMoved| {
        let presentation_id = Some(id.into());
        Event::PlayerMoved(PlayerMoved {
            presentation_id,
            ..moved
        })
    };
    rig.show.tell(&named("first", walk((5, 3), &[(6, 3)])));
    watch(&rig, (2, 50.0));
    rig.show.tell(&named("second", walk((6, 3), &[(7, 3)])));
    let mut lines = vec![];
    for _ in 0..9 {
        lines.extend(watch(&rig, (1, 50.0)));
        let told = rig.told().into_iter();
        lines.extend(told.filter(|told| told.starts_with("shown")));
    }
    assert_eq!(
        lines,
        [
            "run/e/4 123.7 235.1",
            "run/e/6 136.1 241.3",
            "run/e/7 148.5 247.5",
            "shown first",
            "run/e/9 148.5 247.5",
            "run/e/10 160.9 253.7",
            "run/e/12 173.2 259.9",
            "run/e/13 185.6 266.0",
            "idle/e/15 198.0 272.2",
            "shown second",
            "idle/e/16 198.0 272.2",
        ]
    );
}

#[test]
fn a_held_step_leans_over_the_line_and_goes_back() {
    let rig = Rig::new(&[(0, (5, 3))], Art2d::Whole);
    let (id, to) = (player(0), Square::new(6, 3));
    let step = PlayerStepStarted { player: id, to };
    rig.show.tell(&Event::PlayerStepStarted(step));
    assert_eq!(
        watch(&rig, (4, 45.0)),
        [
            "run/e/1 99.0 222.7",
            "run/e/2 110.1 228.3",
            "run/e/4 121.3 233.9",
            "run/e/4 121.3 233.9",
        ]
    );
    let held = PlayerStepHeld { player: id };
    rig.show.tell(&Event::PlayerStepHeld(held));
    assert_eq!(
        watch(&rig, (4, 45.0))[2..],
        ["idle/e/9 99.0 222.7", "idle/e/10 99.0 222.7"]
    );
}

#[test]
fn a_ball_is_carried_in_the_hand_of_the_frame_on_show() {
    let rig = Rig::new(&[(0, (5, 3))], Art2d::Whole);
    let sprite = rig.players.sprite(player(0)).unwrap();
    let rest = Point::new(0.0, -25.7);
    rig.show.step(10.0);
    assert_eq!(sprite.hand(rest), rest);
    rig.put(0, ((6, 3), Status::Active));
    rig.show.tell(&Event::PlayerMoved(walk((5, 3), &[(6, 3)])));
    rig.show.step(10.0);
    assert_eq!(sprite.hand(rest), Point::new(12.0, -30.0));
}

#[test]
fn a_stunned_player_is_drawn_prone_and_faded_from_the_start_of_the_turn() {
    let rig = Rig::new(&[(0, (5, 5)), (0, (5, 7)), (1, (15, 5))], Art2d::Whole);
    rig.change(|game| {
        game.voice = Voice::Showing;
        game.active_team = Some(TeamId::SECOND);
        game.turn.team = Some(TeamId::SECOND);
        game.players[0].status = Status::Stunned;
    });
    let look = || {
        [0, 1].map(|place| {
            let sprite = rig.players.sprite(player(place)).unwrap();
            let is_stunned = sprite.stage().is_visible(sprite.markers.stunned);
            (is_stunned, sprite.stage().alpha(sprite.figure))
        })
    };
    rig.show.playback().set_pace(Pace::Skipped);
    rig.players.reconcile_board();
    assert_eq!(look(), [(true, 1.0), (false, 1.0)]);
    rig.show.command(&Command::EndTurn(Nothing {}));
    for _ in 0..50 {
        rig.show.step(100.0);
    }
    assert_eq!(look(), [(false, 0.55), (false, 1.0)]);
}

#[test]
fn the_trail_of_a_player_thrown_off_the_pitch_fades_away() {
    let rig = Rig::new(&[(0, (5, 5)), (1, (15, 5))], Art2d::Whole);
    let sprite = rig.players.sprite(player(0)).unwrap();
    let path = vec![Point::new(400.0, 40.0)];
    sprite.move_next(alloc::rc::Rc::clone(&sprite).animate_throw(path));
    for _ in 0..20 {
        rig.show.step(20.0);
    }
    let trail = sprite.trail.get().unwrap();
    assert_eq!(trail.tick(), Motion::Moving);
    sprite.take_off();
    for _ in 0..80 {
        rig.show.step(20.0);
    }
    assert_eq!(trail.tick(), Motion::Still);
}

fn throw(from: (i8, i8), to: (i8, i8)) -> Event {
    Event::PlayerMoved(PlayerMoved {
        thrown: Some(true),
        ..walk(from, &[to])
    })
}

fn clip_in_the_air((to, has_moved): ((i8, i8), bool)) -> String {
    let rig = Rig::new(&[(0, (10, 5))], Art2d::Whole);
    rig.put(0, (to, Status::Active));
    rig.change(|game| {
        let moved = has_moved.then_some(player(0));
        game.turn.activated.extend(moved);
    });
    rig.show.tell(&throw((10, 5), to));
    let seen = watch(&rig, (9, 50.0));
    seen[8].split('/').next().unwrap().into()
}

#[test]
fn a_flyer_loops_only_when_he_can_still_run_in() {
    assert_eq!(clip_in_the_air(((17, 5), false)), "loop");
    assert_eq!(clip_in_the_air(((17, 5), true)), "idle");
    assert_eq!(clip_in_the_air(((14, 5), false)), "idle");
    assert_eq!(clip_in_the_air(((11, 5), false)), "idle");
}

fn lands_safely() -> Event {
    Event::ThrowTeammateLanded(ThrowTeammateLanded {
        thrower: player(1),
        thrown: player(0),
        safe_landing: true,
        superb_throw: false,
    })
}

#[test]
fn the_badge_stays_over_his_head_through_the_loop() {
    let rig = Rig::new(&[(0, (10, 5))], Art2d::Whole);
    rig.put(0, ((17, 5), Status::Active));
    rig.show.tell(&throw((10, 5), (17, 5)));
    let sprite = rig.players.sprite(player(0)).unwrap();
    let badge = || {
        let (stage, figure) = (sprite.stage(), sprite.figure);
        stage.position(sprite.markers.carrier_badge).y - stage.position(figure).y
    };
    let before = badge();
    let drift = core::cell::Cell::new(0.0_f64);
    rig.watch((60, 50.0), || {
        drift.set(drift.get().max((badge() - before).abs()));
        String::new()
    });
    assert!(drift.get() < 4.0, "{}", drift.get());
}

#[test]
fn a_loop_goes_over_backwards_and_hangs_until_the_landing_is_known() {
    let rig = Rig::new(&[(0, (10, 5)), (0, (9, 5))], Art2d::Whole);
    rig.put(0, ((17, 5), Status::Active));
    rig.show.tell(&throw((10, 5), (17, 5)));
    let sprite = rig.players.sprite(player(0)).unwrap();
    let flight = rig.watch((60, 50.0), || seen_in_the_air(&sprite));
    let is_over = |line: &String| line.starts_with("loop/e/24") && line.contains("lift 18");
    assert!(flight.iter().any(is_over), "{flight:?}");
    assert!(flight[45].starts_with("loop/e/11"), "{}", flight[45]);
    assert_eq!(flight[45], flight[59]);
    assert!(!flight[59].contains(" 594.0 "), "{}", flight[59]);
    assert_eq!(rig.told(), ["playerMoved", "shown move"]);
    rig.show.tell(&lands_safely());
    let landed = rig.watch((10, 50.0), || seen_in_the_air(&sprite));
    assert!(landed[9].starts_with("idle/e/"), "{}", landed[9]);
    let on_the_square = "594.0 569.2 lift 0.0 tilt 0.0 tall 1.000";
    assert!(landed[9].ends_with(on_the_square), "{}", landed[9]);
}

#[test]
fn a_player_thrown_at_somebody_does_not_wait_for_a_landing() {
    let rig = Rig::new(&[(0, (5, 5)), (1, (9, 5))], Art2d::Whole);
    rig.put(0, ((9, 5), Status::Active));
    rig.show.tell(&throw((5, 5), (9, 5)));
    let sprite = rig.players.sprite(player(0)).unwrap();
    watch(&rig, (25, 50.0));
    assert!(sprite.hover.get().is_none());
    assert!(watch(&rig, (1, 50.0))[0].starts_with("idle/"));
}

fn fall_after_a_throw(extras: Art2d) -> Vec<String> {
    let rig = Rig::new(&[(0, (5, 5))], extras);
    rig.put(0, ((7, 5), Status::Active));
    rig.show.tell(&throw((5, 5), (7, 5)));
    watch(&rig, (20, 50.0));
    let sprite = rig.players.sprite(player(0)).unwrap();
    assert!(sprite.hover.get().is_some());
    rig.put(0, ((7, 5), Status::Prone));
    let fallen = PlayerKnockedDown {
        player: player(0),
        spill: None,
    };
    rig.show.tell(&Event::PlayerKnockedDown(fallen));
    let lines = watch(&rig, (30, 50.0));
    assert!(lines[29].ends_with(" 99.0 321.7"), "{}", lines[29]);
    assert_eq!(rig.told()[3..], ["cue land"]);
    lines
}

fn clips(lines: &[String]) -> Vec<&str> {
    let mut clips: Vec<&str> = lines
        .iter()
        .filter_map(|line| line.split('/').next())
        .collect();
    clips.dedup();
    clips
}

#[test]
fn a_thrown_player_who_fails_to_land_plants_his_face_and_stays_down() {
    let lines = fall_after_a_throw(Art2d::Whole);
    assert_eq!(clips(&lines), ["plant"]);
    assert!(lines.last().unwrap().starts_with("plant/"));
    assert!(lines.last().unwrap().contains("/7 "));
}

#[test]
fn the_ball_drops_to_the_grass_when_the_face_does() {
    let rig = Rig::new(&[(0, (5, 5))], Art2d::Whole);
    let sprite = rig.players.sprite(player(0)).unwrap();
    let rest = Point::new(0.0, -25.7);
    sprite.move_next(alloc::rc::Rc::clone(&sprite).face_plant());
    rig.show.step(50.0);
    rig.show.step(50.0);
    assert_eq!(sprite.hand(rest).x, 0.0);
    for _ in 0..5 {
        rig.show.step(50.0);
    }
    assert_eq!(sprite.hand(rest), Point::new(-22.0, 3.0));
}

#[test]
fn a_body_without_the_face_plant_still_falls_forward() {
    let lines = fall_after_a_throw(Art2d::WithoutExtras);
    assert_eq!(clips(&lines)[1..], ["run", "fall"]);
}
