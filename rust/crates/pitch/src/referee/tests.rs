use alloc::{format, rc::Rc, string::String, sync::Arc, vec::Vec};

use domain::{
    events::{
        Event, RefereeArgued, RefereeBribed, RefereeCall, RefereeCause, RefereeOutcome,
        RefereeScene, RefereeVerdict,
    },
    square::Square,
    state::words::Venue,
    variants::Format,
};

use super::{
    Referee,
    actor::Hand,
    clips::{DRAWN as WAYS, Gait},
    coach, goblin, official,
    route::Route,
    spots::Spots,
};
use crate::{
    camera::CameraController,
    figures::Facing,
    ground::Scenery,
    iso::pixel_to_grid,
    maths::hypot,
    rig::{Art2d, Rig, player},
    show::Device,
    stage::Point,
};

const DRAWN: &str = include_str!("../../../../data/referee-clips.txt");

fn drawn(who: &str, clip: &str) -> Option<u32> {
    DRAWN.lines().find_map(|line| {
        let mut words = line.split_whitespace();
        let is_it = words.next() == Some(who) && words.next() == Some(clip);
        is_it.then(|| words.next()?.parse().ok())?
    })
}

#[test]
fn every_clip_has_all_its_pictures() {
    let casts = [
        (official::WHO, official::ALL.as_slice()),
        (coach::WHO, coach::ALL.as_slice()),
    ];
    for (who, clips) in casts {
        for clip in clips {
            assert_eq!(
                drawn(who, clip.name),
                Some(clip.frames),
                "{who} {}",
                clip.name
            );
        }
    }
}

#[test]
fn everyone_is_drawn_running_and_dragging_every_way() {
    let gaits: [(&str, Gait); 6] = [
        (official::WHO, official::RUN),
        (coach::WHO, coach::RUN),
        (coach::WHO, coach::DRAGGED),
        (goblin::WHO, goblin::DASH),
        (goblin::WHO, goblin::CROUCH),
        (goblin::WHO, goblin::DRAG),
    ];
    for (who, gait) in gaits {
        for way in WAYS {
            let clip = format!("{}/{}", gait.name, way.word());
            assert_eq!(drawn(who, &clip), Some(gait.frames), "{who} {clip}");
        }
    }
    assert_eq!(coach::RUN.frame("coach", Facing::S, 23.0), "coach/run/e/2");
    assert!(Gait::is_mirrored(Facing::S) && !Gait::is_mirrored(Facing::E));
}

#[test]
fn a_route_is_walked_leg_by_leg_and_can_run_on() {
    let corners = [(0.0, 0.0), (100.0, 0.0), (100.0, 50.0)].map(Point::from);
    let route = Route::through(corners.to_vec());
    assert!((route.length() - 200.0).abs() < 1e-9);
    assert_eq!(route.step(50.0).at, Point::new(50.0, 0.0));
    assert_eq!(route.step(150.0).at, Point::new(100.0, 25.0));
    assert_eq!(route.step(900.0).at, route.end());
    assert_eq!(route.clone().back().step(50.0).at, Point::new(100.0, 25.0));
    assert_eq!(route.and_on(20.0).end(), Point::new(100.0, 60.0));
}

#[test]
fn the_referee_stands_toward_midfield_unless_the_other_side_has_more_room() {
    let player = Point::new(0.0, 0.0);
    let hand = |middle, others: &[Point]| Spots::find(player, middle, others).hand;
    assert_eq!(hand(10.0, &[]), Hand::Right);
    assert_eq!(hand(-10.0, &[]), Hand::Left);
    let crowded = [Point::new(49.5, 5.0), Point::new(99.0, 0.0)];
    assert_eq!(hand(10.0, &crowded), Hand::Left);
    let beyond = Spots::find(
        player,
        10.0,
        &[Point::new(99.0, 0.0), Point::new(-50.0, 0.0)],
    );
    assert!(beyond.coach.y.abs() > 10.0);
}

fn scene(id: &str) -> RefereeScene {
    RefereeScene {
        player: player(0),
        team: domain::ids::TeamId::at(0).unwrap(),
        cause: RefereeCause::Foul,
        presentation_id: id.into(),
    }
}

fn argued(swayed: bool) -> RefereeCall {
    let call = scene("argued");
    RefereeCall::Argued(RefereeArgued {
        player: call.player,
        team: call.team,
        cause: call.cause,
        rolls: Vec::from([3]),
        swayed,
        presentation_id: call.presentation_id,
    })
}

fn bribed(works: bool) -> RefereeCall {
    let call = scene("bribed");
    RefereeCall::Bribed(RefereeBribed {
        player: call.player,
        team: call.team,
        cause: call.cause,
        roll: 2,
        works,
        presentation_id: call.presentation_id,
    })
}

fn outcome(result: RefereeVerdict) -> RefereeCall {
    let call = scene("outcome");
    RefereeCall::Outcome(RefereeOutcome {
        player: call.player,
        team: call.team,
        cause: call.cause,
        result,
        presentation_id: call.presentation_id,
    })
}

fn stand() -> Rig {
    stand_with((8, 5))
}

fn stand_with(fouler: (i8, i8)) -> Rig {
    let rig = Rig::new(&[(0, fouler), (1, (12, 3))], Art2d::Whole);
    open_stadium(&rig);
    rig
}

fn open_stadium(rig: &Rig) -> (Rc<Scenery>, Rc<CameraController>) {
    let scenery = Scenery::new(&rig.show);
    let camera = CameraController::new(&rig.show, scenery.grounds());
    Referee::install(&rig.players, (&camera, &scenery));
    rig.watch((5, 20.0), String::new);
    (scenery, camera)
}

fn seconds_shown(rig: &Rig, (call, id): (RefereeCall, &str)) -> f64 {
    rig.told();
    rig.show.tell(&Event::RefereeCall(call));
    for step in 0..500_u32 {
        if rig.told().contains(&format!("shown {id}")) {
            return f64::from(step) * 0.02;
        }
        rig.show.step(20.0);
    }
    panic!("{id} was never shown");
}

fn insult_the_referee(rig: &Rig, place: &str) {
    let calls = [
        (RefereeCall::Called(scene("called")), "called"),
        (RefereeCall::Arguing(scene("arguing")), "arguing"),
        (RefereeCall::Bribing(scene("bribing")), "bribing"),
        (bribed(false), "bribed"),
    ];
    for (call, id) in calls {
        let seconds = seconds_shown(rig, (call, id));
        assert!(seconds < 8.5, "{id} in {place} took {seconds}");
    }
}

fn people(rig: &Rig) -> usize {
    let stage = rig.show.stage();
    stage.children(stage.world()).len()
}

#[test]
fn each_question_waits_for_its_scene_and_everyone_leaves_after_it() {
    let rig = stand();
    let before = people(&rig);
    let steps = [
        (RefereeCall::Called(scene("called")), "called", 3.0..5.5),
        (RefereeCall::Arguing(scene("arguing")), "arguing", 2.0..4.5),
        (argued(false), "argued", 1.2..2.5),
        (RefereeCall::Bribing(scene("bribing")), "bribing", 1.0..2.0),
        (bribed(true), "bribed", 2.5..4.0),
        (outcome(RefereeVerdict::Bribed), "outcome", 0.0..0.2),
    ];
    for (call, id, range) in steps {
        let seconds = seconds_shown(&rig, (call, id));
        let is_close = rig.show.stage().camera().zoom() > 1.0;
        assert_eq!(is_close, id != "outcome" || seconds < 0.1, "{id}");
        assert!(range.contains(&seconds), "{id} took {seconds}");
    }
    rig.watch((150, 20.0), String::new);
    assert_eq!(people(&rig), before);
    let camera = rig.show.stage().camera();
    assert!(camera.zoom() < 1.0, "{}", camera.zoom());
    assert!(rig.players.sprite(player(0)).unwrap().is_visible());
}

#[test]
fn an_insulted_referee_has_the_coach_and_the_player_dragged_away() {
    let rig = stand();
    let before = people(&rig);
    seconds_shown(&rig, (RefereeCall::Called(scene("called")), "called"));
    seconds_shown(&rig, (RefereeCall::Bribing(scene("bribing")), "bribing"));
    let seconds = seconds_shown(&rig, (bribed(false), "bribed"));
    assert!((4.0..8.0).contains(&seconds), "{seconds}");
    let fouler = rig.players.sprite(player(0)).unwrap();
    assert!(!fouler.is_visible());
    assert!((rig.show.stage().alpha(fouler.node()) - 1.0).abs() < 1e-9);
    assert_eq!(people(&rig), before + 2, "the referee and the bag");
    seconds_shown(&rig, (outcome(RefereeVerdict::SentOff), "outcome"));
    rig.watch((150, 20.0), String::new);
    assert_eq!(people(&rig), before);
}

#[test]
fn everyone_finds_the_way_in_every_venue() {
    let venues = [
        Venue::Street,
        Venue::Beach,
        Venue::GutterStreet,
        Venue::GutterSewer,
        Venue::Deathbowl,
    ];
    for venue in venues {
        let rig = Rig::new(&[(0, (8, 5)), (1, (12, 3))], Art2d::Whole);
        rig.change(|game| game.format = Format::of(None, Some(venue)));
        open_stadium(&rig);
        let before = people(&rig);
        insult_the_referee(&rig, &format!("{venue:?}"));
        seconds_shown(&rig, (outcome(RefereeVerdict::SentOff), "outcome"));
        rig.watch((150, 20.0), String::new);
        assert_eq!(people(&rig), before, "{venue:?}");
    }
}

#[test]
fn the_coach_leaves_his_place_at_the_sideline_and_is_back_there_afterwards() {
    let rig = Rig::new(&[(0, (8, 5)), (1, (12, 3))], Art2d::Whole);
    rig.change(|game| {
        let card = Arc::make_mut(&mut game.teams[0].card);
        card.coaches = 1;
    });
    let (scenery, _) = open_stadium(&rig);
    let seat = scenery.crew_of(scene("").team).next().unwrap();
    let is_seated = || rig.show.stage().is_visible(seat);
    seconds_shown(&rig, (RefereeCall::Called(scene("called")), "called"));
    assert!(is_seated());
    seconds_shown(&rig, (RefereeCall::Arguing(scene("arguing")), "arguing"));
    assert!(!is_seated());
    seconds_shown(&rig, (outcome(RefereeVerdict::SentOff), "outcome"));
    assert!(!is_seated());
    rig.watch((150, 20.0), String::new);
    assert!(is_seated());
}

#[test]
fn a_foul_in_the_far_corner_is_over_before_the_match_stops_waiting() {
    for corner in [(0, 10), (19, 10), (19, 0), (0, 0)] {
        let rig = stand_with(corner);
        insult_the_referee(&rig, &format!("{corner:?}"));
        let fouler = rig.players.sprite(player(0)).unwrap();
        let Square { y, .. } = pixel_to_grid(fouler.position());
        assert!(y < 0, "dragged to {:?}", fouler.position());
    }
}

#[test]
fn the_camera_travels_with_a_dragged_player_at_the_zoom_the_coach_chose() {
    let rig = Rig::new(&[(0, (8, 5)), (1, (12, 3))], Art2d::Whole);
    rig.show.set_device(Device {
        is_phone: true,
        ..rig.show.device()
    });
    let (_, camera) = open_stadium(&rig);
    camera.zoom_at(Point::new(500.0, 400.0), 8.0);
    camera.release();
    let zoom = rig.show.stage().camera().zoom();
    insult_the_referee(&rig, "a zoomed match");
    assert!(rig.show.stage().frame().is_some());
    let player = rig.players.sprite(player(0)).unwrap().position();
    let middle = rig.show.stage().camera().midpoint();
    assert!((rig.show.stage().camera().zoom() - zoom).abs() < 1e-9);
    let away = hypot(middle.x - player.x, middle.y - player.y);
    assert!(away < 150.0, "{middle:?} {player:?}");
}

#[test]
fn a_match_that_catches_up_answers_every_step_and_leaves_nobody_behind() {
    let rig = stand();
    let before = people(&rig);
    for call in [
        RefereeCall::Called(scene("called")),
        RefereeCall::Arguing(scene("arguing")),
        argued(true),
        outcome(RefereeVerdict::Swayed),
    ] {
        rig.show.tell(&Event::RefereeCall(call));
    }
    rig.watch((400, 20.0), String::new);
    let told = rig.told();
    for id in ["called", "arguing", "argued", "outcome"] {
        assert!(told.contains(&format!("shown {id}")), "{id}");
    }
    assert_eq!(people(&rig), before);
}

#[test]
fn a_coach_who_wants_less_motion_gets_the_question_at_once() {
    let rig = stand();
    rig.show.set_device(Device {
        has_reduced_motion: true,
        ..rig.show.device()
    });
    let seconds = seconds_shown(&rig, (RefereeCall::Called(scene("called")), "called"));
    assert!(seconds < 0.1);
}
