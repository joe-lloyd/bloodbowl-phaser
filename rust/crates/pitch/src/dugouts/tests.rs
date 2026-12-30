use alloc::{boxed::Box, format, string::String, vec::Vec};

use domain::{
    events::{CrowdAttacks, Event, PlayerPushedIntoCrowd},
    square::Square,
    state::words::{Phase, Status},
};

use super::Dugouts;
use crate::{
    camera::CameraController,
    ground::Scenery,
    players::CrowdPunch,
    rig::{Art2d, Rig, player},
    stage::Node,
};

fn leaves_as(status: Status) -> (Rig, Node) {
    let rig = Rig::new(&[(0, (5, 3)), (1, (12, 3))], Art2d::Whole);
    let scenery = Scenery::new(&rig.show);
    Dugouts::install(&rig.show, &scenery, &rig.players);
    rig.change(|game| {
        game.players[0].at = None;
        game.players[0].status = status;
    });
    let gone = rig.show.live().players[0].clone();
    rig.show.tell(&Event::PlayerStatusChanged(Box::new(gone)));
    let sprites = rig.players.cast().sprites();
    let pitch_side = rig.players.sprite(player(0)).unwrap().node();
    let patient = sprites
        .iter()
        .find(|sprite| sprite.id() == player(0) && sprite.node() != pitch_side);
    let patient = patient.unwrap().node();
    (rig, patient)
}

fn watch(rig: &Rig, patient: Node, steps: usize) -> Vec<String> {
    let stage = rig.show.stage();
    rig.watch((steps, 100.0), || {
        let at = stage.position(patient);
        let is_seen = stage.is_visible(patient);
        format!("{:.1} {:.1} {is_seen}", at.x, at.y)
    })
}

#[test]
fn medics_carry_a_knocked_out_player_to_his_box() {
    let (rig, patient) = leaves_as(Status::Ko);
    let carried = watch(&rig, patient, 76);
    assert_eq!(carried[5], "99.0 222.7 true");
    assert_eq!(carried[20], "99.0 222.7 true");
    assert_ne!(carried[50], "99.0 222.7 true");
    assert_ne!(carried[70], "247.5 49.5 true");
    assert_eq!(carried[75], "247.5 49.5 true");
    let left = rig.players.sprite(player(0)).unwrap();
    assert!(!left.is_visible());
}

#[test]
fn a_reserve_walks_off_through_the_sideline() {
    let (rig, patient) = leaves_as(Status::Reserve);
    let walked = watch(&rig, patient, 40);
    assert_eq!(walked[0], "99.0 222.7 true");
    assert_eq!(walked[39], "396.0 123.7 true");
    assert!(walked.iter().all(|line| line.ends_with("true")));
}

fn kickoff_at_the_edge() -> Rig {
    let rig = Rig::new(&[(0, (5, 0)), (1, (12, 3))], Art2d::Whole);
    let scenery = Scenery::new(&rig.show);
    let camera = CameraController::new(&rig.show, scenery.grounds());
    Dugouts::install(&rig.show, &scenery, &rig.players);
    CrowdPunch::install(&rig.players, &camera);
    rig.change(|game| {
        game.phase = Phase::Kickoff;
        game.players[0].at = None;
    });
    rig
}

#[test]
fn the_crowd_strikes_before_a_kickoff_victim_is_taken_to_the_dugout() {
    let rig = kickoff_at_the_edge();
    let victim = rig.players.sprite(player(0)).unwrap();
    let push = PlayerPushedIntoCrowd {
        player: player(0),
        exit_square: Square::new(5, 0),
        into: Square::new(5, -1),
        pushed: None,
        awaits_follow_up: None,
    };
    rig.show.tell(&Event::PlayerPushedIntoCrowd(push));
    rig.players.refresh_dugouts();
    rig.show.tell(&Event::CrowdAttacks(CrowdAttacks {
        player: player(0),
        presentation_id: "crowd".into(),
    }));
    for _ in 0..40 {
        rig.show.step(100.0);
    }
    let told = rig.told();
    assert!(told.iter().any(|event| event == "shown crowd"), "{told:?}");
    assert!(victim.is_visible());
    let mut gone = rig.show.live().players[0].clone();
    gone.status = Status::Reserve;
    rig.show.tell(&Event::PlayerStatusChanged(Box::new(gone)));
    for _ in 0..60 {
        rig.show.step(100.0);
    }
    assert!(!victim.is_visible());
}
