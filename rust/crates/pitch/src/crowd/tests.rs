use alloc::{collections::BTreeSet, format, rc::Rc, string::String, vec::Vec};

use domain::{
    events::{
        BallFlight, BallPlaced, CrowdTakesBall, Event, Fumbler, PassFumbled, PlayerPushedIntoCrowd,
    },
    square::Square,
    state::turn::BallSlot,
    variants::Format,
};

use super::{
    acts::Act,
    cast::{FANS, Fan, fan_for},
    hands::{hand_of, is_drawn},
    side::{Side, Spot},
    throwers::CrowdThrowers,
    thugs::{BRAWL_MS, ELF, GANG, GOBLIN, ORC},
};
use crate::{
    ball::Ball,
    camera::CameraController,
    figures::Facing,
    ground::Scenery,
    iso::{grid_to_pixel, pixel_to_grid},
    rig::{Art2d, Rig, player},
    stage::Point,
};

fn edge((x, y): (i8, i8), (a, b): (i8, i8)) -> Side {
    Side::of(
        Format::of(None, None).layout,
        Square::new(x, y),
        Square::new(a, b),
    )
}

#[test]
fn the_elf_shoves_toward_midfield_and_the_goblin_kicks_back_toward_the_pitch() {
    for (side, expected) in [
        (
            edge((4, 0), (5, -1)),
            ["block/e/7", "punch/w/3", "kick/s/3"],
        ),
        (
            edge((15, 10), (15, 11)),
            ["block/w/7", "punch/e/3", "kick/n/3"],
        ),
        (
            edge((0, 2), (-1, 3)),
            ["block/s/7", "punch/n/3", "kick/e/3"],
        ),
        (
            edge((19, 9), (20, 9)),
            ["block/n/7", "punch/s/3", "kick/w/3"],
        ),
    ] {
        let frames = GANG.map(|thug| thug.pose(side, thug.hits).unwrap().frame);
        assert_eq!(frames, expected);
    }
}

#[test]
fn each_hit_lands_at_full_reach_before_the_gang_runs_home() {
    let side = edge((4, 0), (4, -1));
    assert!(GOBLIN.pose(side, 1179.0).is_none());
    for (thug, when, spot) in [
        (&ELF, 680.0, Spot::new(-0.55, 0.15)),
        (&ORC, 1240.0, Spot::new(1.45, 0.15)),
        (&GOBLIN, 2020.0, Spot::new(0.25, 0.02)),
    ] {
        let hit = thug.pose(side, when).unwrap();
        let target = side.at(spot);
        assert!((hit.at.x - target.x).abs() < 1e-8);
        assert!((hit.at.y - target.y).abs() < 1e-8);
        let home = thug.pose(side, BRAWL_MS).unwrap();
        assert!(home.alpha.abs() <= f64::EPSILON);
        assert!(home.frame.starts_with("run/n/"));
    }
}

fn frames(act: &Act, (start, end): (f64, f64)) -> BTreeSet<String> {
    let sides = [
        edge((4, 0), (4, -1)),
        edge((15, 10), (15, 11)),
        edge((0, 2), (-1, 2)),
        edge((19, 9), (20, 9)),
    ];
    let mut seen = BTreeSet::new();
    for side in sides {
        for target in Facing::ALL {
            let mut elapsed = start;
            while elapsed <= end {
                seen.insert(act.pose(elapsed, (side, target)).unwrap().frame);
                elapsed += 10.0;
            }
        }
    }
    seen
}

#[test]
fn every_moment_of_every_thrower_has_a_picture() {
    for Fan {
        name,
        fetch,
        throws,
        ..
    } in FANS
    {
        for act in [fetch, throws] {
            let shown = frames(act, (0.0, act.ends));
            let missing: Vec<_> = shown.iter().filter(|it| !is_drawn(name, it)).collect();
            assert!(missing.is_empty(), "{name} {missing:?}");
        }
    }
}

#[test]
fn a_thrower_holds_the_ball_in_the_hand_until_the_throwing_frame() {
    let side = edge((4, 0), (4, -1));
    for fan in FANS {
        let stage = (side, Facing::Se);
        let release = fan.throws.pose(fan.releases, stage).unwrap().frame;
        let Some(grabs) = fan.grabs else {
            assert_eq!(release, "kick/s/3");
            continue;
        };
        assert!(release.starts_with("pass/") && release.ends_with("/8"));
        let mut held = frames(&fan.fetch, (grabs, fan.fetch.ends));
        held.extend(frames(&fan.throws, (0.0, fan.releases)));
        for frame in held {
            assert!(hand_of(fan.name, &frame).is_some(), "{} {frame}", fan.name);
        }
    }
}

#[test]
fn a_thrower_throws_from_where_the_dice_found_it_and_goes_home() {
    let stage = (edge((4, 0), (4, -1)), Facing::S);
    for Fan { fetch, throws, .. } in FANS {
        let waits = fetch.pose(fetch.ends, stage).unwrap();
        let begins = throws.pose(0.0, stage).unwrap();
        assert!((waits.offset.x - begins.offset.x).abs() < 1e-8);
        assert!((waits.offset.y - begins.offset.y).abs() < 1e-8);
        assert!(fetch.pose(0.0, stage).unwrap().alpha.abs() <= f64::EPSILON);
        assert!(throws.pose(throws.ends, stage).unwrap().alpha.abs() <= f64::EPSILON);
    }
}

#[test]
fn everyone_gets_a_turn_before_anyone_throws_again() {
    let turns = |seed| [0, 1, 2, 3, 4].map(|turn| fan_for(seed, turn).name);
    assert_eq!(BTreeSet::from(turns(-7)).len(), FANS.len());
    assert_ne!(turns(1), turns(2));
    assert_eq!(fan_for(8, 5).name, fan_for(8, 0).name);
}

fn ball_placed_at(square: Square) -> BallPlaced {
    BallPlaced {
        x: i32::from(square.x),
        y: i32::from(square.y),
        awaits_follow_up: None,
    }
}

struct Stand {
    rig: Rig,
    ball: Rc<Ball>,
}

impl Stand {
    fn new(player_at: (i8, i8)) -> Self {
        let rig = Rig::new(&[(0, player_at), (1, (12, 3))], Art2d::Whole);
        rig.change(|game| game.balls[0].at = Some(Square::new(5, 0)));
        let scenery = Scenery::new(&rig.show);
        let camera = CameraController::new(&rig.show, scenery.grounds());
        let ball = Ball::new(&rig.show, &rig.pitch, &rig.players);
        CrowdThrowers::install(&rig.show, &ball, &camera);
        Self { rig, ball }
    }

    fn with_a_loose_ball() -> Self {
        Self::new((8, 5))
    }

    fn with_a_carrier_pushed_out() -> Self {
        let stand = Self::new((5, 0));
        stand.rig.change(|game| {
            game.balls[0].at = None;
            game.players[0].at = None;
        });
        let push = PlayerPushedIntoCrowd {
            player: player(0),
            exit_square: Square::new(5, 0),
            into: Square::new(5, -1),
            pushed: None,
            awaits_follow_up: None,
        };
        stand.rig.show.tell(&Event::PlayerPushedIntoCrowd(push));
        stand
    }

    fn run(&self, steps: usize) -> Vec<Point> {
        let see = |_| {
            self.rig.show.step(20.0);
            self.rig.show.tell(&Event::RefreshBoard);
            self.ball.pose().unwrap().0
        };
        (0..steps).map(see).collect()
    }

    fn fly(&self, (from, to): (Square, Square), id: &str) {
        self.rig.show.tell(&Event::BallFlight(BallFlight {
            kind: "throw-in".into(),
            from: Some(from),
            via: Vec::new(),
            to,
            presentation: id.into(),
        }));
    }

    fn is_told(&self, words: &str) -> bool {
        self.rig.told().iter().any(|told| told == words)
    }

    fn take(&self, from: Square, id: &str) {
        self.rig.show.tell(&Event::CrowdTakesBall(CrowdTakesBall {
            from,
            exit: None,
            presentation: id.into(),
        }));
        self.run(150);
        assert!(self.is_told(&format!("shown {id}")));
    }
}

#[test]
fn the_ball_stays_in_sight_from_the_push_until_the_crowd_throws_it_back() {
    let stand = Stand::with_a_carrier_pushed_out();
    let victim = stand.rig.players.sprite(player(0)).unwrap();
    stand.run(20);
    assert!(victim.is_marked_as_carrier());
    stand.take(Square::new(5, 0), "taken");
    assert!(!victim.is_marked_as_carrier());
    let (held, _) = stand.ball.pose().unwrap();
    assert!(pixel_to_grid(held).y < 0);

    let landing = Square::new(7, 4);
    stand.rig.change(|game| game.balls[0].at = Some(landing));
    stand.fly((Square::new(5, 0), landing), "back");
    let flown = stand.run(250);
    assert!(stand.is_told("shown back"));
    let (end, at) = (flown.last().unwrap(), grid_to_pixel(landing));
    assert!((end.x - at.x).abs() < 1e-6 && (end.y - at.y).abs() < 1e-6);
}

#[test]
fn a_ball_thrown_out_again_lands_beyond_the_line_for_the_next_of_the_crowd() {
    let stand = Stand::with_a_carrier_pushed_out();
    stand.take(Square::new(5, 0), "taken");
    stand.fly((Square::new(5, 0), Square::new(-1, 3)), "out");
    stand.run(250);
    assert!(stand.is_told("shown out"));
    let (lies, height) = stand.ball.pose().unwrap();
    assert_eq!(pixel_to_grid(lies), Square::new(-1, 3));
    assert!(height.abs() <= f64::EPSILON);
    stand.take(Square::new(0, 3), "taken again");
}

#[test]
fn a_ball_that_bounces_out_is_picked_up_where_it_landed() {
    let stand = Stand::with_a_loose_ball();
    let out = Square::new(5, -1);
    stand.rig.show.tell(&Event::PassFumbled(PassFumbled {
        player: Fumbler::Bounce,
        position: Square::new(5, 0),
        bounce_position: out,
        presentation_id: Some("bounced".into()),
    }));
    stand.rig.watch((60, 20.0), String::new);
    assert!(stand.is_told("shown bounced"));
    stand.rig.change(|game| game.balls[0].at = None);
    let (lies, _) = stand.ball.pose().unwrap();
    assert_eq!(pixel_to_grid(lies), out);
    stand.take(Square::new(5, 0), "taken");
    let (held, _) = stand.ball.pose().unwrap();
    let square = pixel_to_grid(held);
    assert!(square.y < 0 && (4..=6).contains(&square.x), "{square:?}");
}

#[test]
fn a_reconnected_coach_sees_the_ball_where_it_was_thrown_and_nobody_left_behind() {
    let stand = Stand::with_a_carrier_pushed_out();
    let stage = stand.rig.show.stage();
    stand.run(100);
    let people = stage.children(stage.world()).len();
    let (from, landing) = (Square::new(5, 0), Square::new(7, 4));
    for (id, to) in [("out", Square::new(-1, 3)), ("back", landing)] {
        stand.rig.show.tell(&Event::CrowdTakesBall(CrowdTakesBall {
            from,
            exit: None,
            presentation: format!("taken {id}"),
        }));
        if to == landing {
            stand.rig.change(|game| game.balls[0].at = Some(landing));
        }
        stand.fly((from, to), id);
    }
    let end = *stand.run(400).last().unwrap();
    assert_eq!(pixel_to_grid(end), landing);
    assert_eq!(stage.children(stage.world()).len(), people);
}

#[test]
fn the_ball_that_went_out_is_fetched_and_the_other_stays_on_its_square() {
    let stand = Stand::with_a_loose_ball();
    let (out, other) = (Square::new(4, -1), Square::new(6, 0));
    stand.rig.change(|game| {
        let second = BallSlot {
            at: Some(other),
            ..game.balls[0]
        };
        game.balls.push(second);
        game.balls[0].at = Some(Square::new(4, 0));
    });
    stand.run(5);
    stand.rig.show.tell(&Event::PassFumbled(PassFumbled {
        player: Fumbler::Bounce,
        position: Square::new(4, 0),
        bounce_position: out,
        presentation_id: None,
    }));
    stand.rig.watch((60, 20.0), String::new);
    stand.rig.change(|game| game.balls[0].at = None);
    stand.rig.show.tell(&Event::CrowdTakesBall(CrowdTakesBall {
        from: Square::new(5, 0),
        exit: Some(out),
        presentation: "taken".into(),
    }));
    let taken = stand.ball.leave_pitch(out);
    assert_eq!(pixel_to_grid(taken.position()), out);
    stand.run(150);
    let (stays, _) = stand.ball.pose().unwrap();
    assert_eq!(pixel_to_grid(stays), other);
}

#[test]
fn a_throw_back_during_catch_up_is_not_cut_short_by_the_wall_before_it() {
    let stand = Stand::with_a_loose_ball();
    let (from, exit, landing) = (Square::new(1, 0), Square::new(-1, 1), Square::new(6, 4));
    stand.rig.change(|game| game.balls[0].at = None);
    let ricochet = BallFlight {
        kind: "ricochet".into(),
        from: Some(from),
        via: Vec::from([Square::new(1, -1), Square::new(0, 1)]),
        to: exit,
        presentation: "wall".into(),
    };
    stand.rig.show.tell(&Event::BallFlight(ricochet));
    let taken = CrowdTakesBall {
        from: Square::new(0, 1),
        exit: Some(exit),
        presentation: "taken".into(),
    };
    stand.rig.show.tell(&Event::CrowdTakesBall(taken));
    stand.rig.change(|game| game.balls[0].at = Some(landing));
    stand.fly((Square::new(0, 1), landing), "back");
    let placed = Event::BallPlaced(ball_placed_at(landing));
    stand.rig.show.tell(&placed);
    stand.rig.watch((400, 20.0), String::new);
    let (lies, height) = stand.ball.pose().unwrap();
    assert_eq!(pixel_to_grid(lies), landing);
    assert!(height.abs() <= f64::EPSILON);
}
