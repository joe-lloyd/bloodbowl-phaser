use alloc::{format, string::String, vec::Vec};

use domain::events::{
    Event, RefereeArgued, RefereeBribed, RefereeCall, RefereeCause, RefereeOutcome, RefereeScene,
    RefereeVerdict,
};

use super::{Referee, actor::Hand, clips::Clip, coach, goblin, official, spots::Spots};
use crate::{
    camera::CameraController,
    ground::Scenery,
    rig::{Art2d, Rig, player},
    show::Device,
    stage::Point,
};

const DRAWN: &str = include_str!("../../../../data/referee-clips.txt");

fn drawn(who: &str, clip: &Clip) -> Option<u32> {
    DRAWN.lines().find_map(|line| {
        let mut words = line.split_whitespace();
        let is_it = words.next() == Some(who) && words.next() == Some(clip.name);
        is_it.then(|| words.next()?.parse().ok())?
    })
}

#[test]
fn every_clip_has_all_its_pictures() {
    let casts = [
        (official::WHO, official::ALL.as_slice()),
        (coach::WHO, coach::ALL.as_slice()),
        (goblin::WHO, goblin::ALL.as_slice()),
    ];
    for (who, clips) in casts {
        for clip in clips {
            assert_eq!(drawn(who, clip), Some(clip.frames), "{who} {}", clip.name);
        }
    }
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
    let rig = Rig::new(&[(0, (8, 5)), (1, (12, 3))], Art2d::Whole);
    let scenery = Scenery::new(&rig.show);
    let camera = CameraController::new(&rig.show, scenery.grounds());
    Referee::install(&rig.players, &camera);
    rig.watch((5, 20.0), String::new);
    rig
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

fn people(rig: &Rig) -> usize {
    let stage = rig.show.stage();
    stage.children(stage.world()).len()
}

#[test]
fn each_question_waits_for_its_scene_and_everyone_leaves_after_it() {
    let rig = stand();
    let before = people(&rig);
    let steps = [
        (RefereeCall::Called(scene("called")), "called", 3.0..4.0),
        (RefereeCall::Arguing(scene("arguing")), "arguing", 2.0..3.0),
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
    rig.watch((100, 20.0), String::new);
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
    rig.watch((100, 20.0), String::new);
    assert_eq!(people(&rig), before);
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
