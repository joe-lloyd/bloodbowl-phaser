use std::{path::Path, sync::Arc};

use boundary::{read_recording, rulebook};
use domain::{
    commands::DeploymentRole,
    dice::Dice,
    engine::Engine,
    events::{Event, RouteRollKind},
    game::{Match, Voice},
    managers::{ball_manager::throw_in, dump_off::dump_off_target},
    reel::{Beat, Said},
    restore::restore,
    rules::{
        jump::RouteStep,
        move_legs::{LegContext, MoveLeg, Stride, plan_move_legs},
        pass_path::path_crosses_off_pitch,
        ricochet_pass::{RicochetPathArgs, ricochet_path},
        roll_preview::{
            CatchTargetArgs, PickupTargetArgs, StepBetween, catch_target, dodge_target,
            jump_target, pickup_target, secure_ball_target,
        },
    },
    service::drive_lifecycle::reset_activation_marks,
    setup::slot_fit::{Fitting, Slot, Standing, exposure, slot_fit, standing_worth},
    skill::{Known, Skill},
    skills::contexts::CatchOrigin,
    square::Square,
    state::{
        moves::ThrowIn,
        player::Player,
        words::{ConditionKind, MatchType, Status, Venue, Weather},
    },
    validators::movement_validator::{FindPathArgs, find_path},
    variants::Format,
};

fn start(file: &str) -> Result<Match, String> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../recordings")
        .join(file);
    let recording = read_recording(&path)?;
    restore(&recording.save, rulebook())
}

fn movement(from: Square, path: &[RouteStep], remaining: i32) -> Result<Vec<MoveLeg>, String> {
    let game = start("gutter-bowl-7000.jsonl.gz")?;
    let ctx = LegContext {
        format: &game.format,
        player: game.players.first().ok_or("no player in recording")?,
        opponents: &[],
        ma: remaining,
        allowance: remaining,
        used: 0,
        rush_modifier: 0,
        dodge_modifier: 0,
        pickup: None,
    };
    Ok(plan_move_legs(from, path, &ctx))
}

#[test]
fn the_last_unmarked_step_does_not_need_a_rush_or_dodge() {
    let legs = movement(Square::new(4, 4), &[RouteStep::to(Square::new(5, 4))], 1).unwrap();
    let leg = legs.first().unwrap();
    assert_eq!(leg.stride, Stride::Walk);
    assert_eq!(leg.risk, []);
}

#[test]
fn a_safe_climb_can_spend_exactly_the_remaining_movement() {
    let from = Square::new(11, 1);
    let path = [
        RouteStep::to(Square::new(12, 1)),
        RouteStep::to(Square::new(13, 1)),
    ];
    for (steps, remaining) in [
        (path.first_chunk::<1>().unwrap().as_slice(), 3),
        (path.as_slice(), 4),
    ] {
        let legs = movement(from, steps, remaining).unwrap();
        let leg = legs.first().unwrap();
        assert_eq!(leg.risk, []);
        assert!(
            matches!(&leg.stride, Stride::Climb(choice) if choice.safe.is_empty()
            && choice.reckless.first().is_some_and(|roll| roll.kind == RouteRollKind::Barricade))
        );
    }
}

#[test]
fn a_three_on_a_missed_ricochet_moves_right_at_the_top_and_left_at_the_bottom() {
    let mut game = start("street-bowl-7000.jsonl.gz").unwrap();
    let bottom = game.format.layout.rows;
    for (y, x) in [(-1, 6), (bottom, 4)] {
        game.dice = Dice::new(14);
        let args = RicochetPathArgs {
            from: Square::new(5, 3),
            wall: Square::new(5, y),
            accurate: false,
        };
        let pass = ricochet_path(&mut game, args).unwrap();
        assert_eq!(pass.wall, Square::new(x, y));
    }
}

fn athlete(source: &Player, skills: &[Skill]) -> Player {
    let mut player = source.clone();
    player.status = Status::Active;
    player.conditions = None;
    player.at = Some(Square::new(4, 4));
    player.skills = skills.iter().copied().map(Known::plain).collect();
    player.stats.ag = 3;
    player.stats.st = 3;
    player.stats.ma = 6;
    player.stats.av = 8;
    player.rest = Arc::default();
    Arc::make_mut(&mut player.card).cost = 100_000;
    player
}

#[test]
fn the_preview_counts_tails_on_departure_and_titchy_only_for_jumping() {
    let game = start("gutter-bowl-7000.jsonl.gz").unwrap();
    let source = game.players.first().unwrap();
    let mut tail = athlete(source, &[Skill::PrehensileTail]);
    tail.at = Some(Square::new(3, 4));
    let mut tiny = athlete(source, &[Skill::Titchy]);
    tiny.at = Some(Square::new(6, 4));
    let rivals = [&tail, &tiny];
    let targets = |skills: &[Skill]| {
        let player = athlete(source, skills);
        let step = StepBetween {
            player: &player,
            opponents: &rivals,
            from: Square::new(4, 4),
            to: Square::new(5, 4),
        };
        (dodge_target(&step, 0), jump_target(&step))
    };
    assert_eq!(targets(&[]), (4, 5));
    assert_eq!(targets(&[Skill::Leap, Skill::Titchy]), (3, 4));
    assert_eq!(targets(&[Skill::VeryLongLegs, Skill::TwoHeads]), (3, 4));
    assert_eq!(targets(&[Skill::Pogo]), (4, 3));
}

#[test]
fn big_hand_negates_rain_and_markers_but_extra_arms_only_helps_an_ordinary_pickup() {
    let mut game = start("gutter-bowl-7000.jsonl.gz").unwrap();
    let source = game.players.first().unwrap();
    game.weather = Weather::PouringRain;
    let opponent = athlete(source, &[]);
    let targets = |skills: &[Skill]| {
        let player = athlete(source, skills);
        let args = PickupTargetArgs {
            player: &player,
            opponents: &[&opponent],
            square: Square::new(4, 5),
        };
        (
            pickup_target(&game, &args),
            secure_ball_target(&game, &args),
        )
    };
    assert_eq!(targets(&[]), (5, 4));
    assert_eq!(targets(&[Skill::ExtraArms]), (4, 4));
    assert_eq!(targets(&[Skill::BigHand]), (3, 2));
}

#[test]
fn disturbing_presence_reaches_three_squares_even_with_nerves_of_steel() {
    let mut game = start("gutter-bowl-7000.jsonl.gz").unwrap();
    let source = game.players.first().unwrap();
    game.weather = Weather::Nice;
    let mut marker = athlete(source, &[]);
    marker.at = Some(Square::new(3, 4));
    let targets = |distance: i8, skills: &[Skill]| {
        let player = athlete(source, skills);
        let mut aura = athlete(source, &[Skill::DisturbingPresence]);
        aura.at = Some(Square::new(4 + distance, 4));
        let target = |origin| {
            catch_target(
                &game,
                &CatchTargetArgs {
                    player: &player,
                    opponents: &[&marker, &aura],
                    origin,
                },
            )
        };
        (target(CatchOrigin::Pass), target(CatchOrigin::Handoff))
    };
    assert_eq!(targets(4, &[]), (4, 4));
    assert_eq!(targets(3, &[]), (5, 5));
    assert_eq!(
        targets(3, &[Skill::NervesOfSteel, Skill::DivingCatch]),
        (3, 4)
    );
    assert_eq!(targets(3, &[Skill::ExtraArms]), (4, 4));
}

#[test]
fn a_route_walks_straight_past_a_rival_who_has_lost_his_tackle_zone() {
    let game = start("sevens-7000.jsonl.gz").unwrap();
    let source = game.players.first().unwrap();
    let runner = athlete(source, &[]);
    let mut troll = athlete(source, &[]);
    troll.at = Some(Square::new(6, 3));
    let route = |troll: &Player| {
        let args = FindPathArgs {
            player: &runner,
            target: Square::new(8, 4),
            opponents: &[troll],
            teammates: &[],
            movement_used: 0,
        };
        let found = find_path(&game.format, args);
        found.path.iter().all(|step| step.square.y == 4)
    };
    assert!(!route(&troll));
    troll.add_condition(ConditionKind::Distracted, None);
    assert!(route(&troll));
}

fn close(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() < 1e-8,
        "{actual} instead of {expected}"
    );
}

#[test]
fn a_centre_line_slot_compares_the_receiving_and_kicking_roles() {
    let game = start("gutter-bowl-7000.jsonl.gz").unwrap();
    let source = game.players.first().unwrap();
    let frame = *game.format.layout.frames.first().unwrap();
    let player = athlete(
        source,
        &[
            Skill::Block,
            Skill::Guard,
            Skill::Tackle,
            Skill::Catch,
            Skill::SureHands,
            Skill::Dodge,
        ],
    );
    assert!((exposure(&player) - 2.0 / 3.0).abs() < 1e-8);
    let at_line = |role, kicking| {
        let slot = Slot {
            square: frame.square_at(frame.arm.scrimmage, frame.arm.width / 2),
            role,
        };
        let standing = Standing {
            player: &player,
            frame,
            kicking,
        };
        slot_fit(Fitting { slot, standing })
    };
    for (role, receiving, kicking) in [
        (DeploymentRole::Line, 8.75, 8.75),
        (DeploymentRole::Support, 9.0, 8.5),
        (DeploymentRole::Flank, 11.0, 9.75),
        (DeploymentRole::Deep, 10.5, 10.0),
    ] {
        close(at_line(Some(role), false), receiving);
        close(at_line(Some(role), true), kicking);
    }
    close(at_line(None, false), 9.0);
}

#[test]
fn a_strength_five_player_pays_for_depth_and_distance_from_centre() {
    let game = start("gutter-bowl-7000.jsonl.gz").unwrap();
    let source = game.players.first().unwrap();
    let frame = *game.format.layout.frames.first().unwrap();
    let mut player = athlete(source, &[]);
    player.stats.st = 5;
    player.stats.ma = 5;
    let worth = |across, kicking| {
        let standing = Standing {
            player: &player,
            frame,
            kicking,
        };
        standing_worth(standing, frame.square_at(frame.arm.scrimmage - 2, across))
    };
    assert!(exposure(&player).abs() < 1e-8);
    close(worth(7, false), -1.3);
    close(worth(5, false), -2.3);
    close(worth(3, true), -0.2);
    close(worth(0, true), -3.5);
}

#[test]
fn presentation_waits_are_ordered_and_bound_to_the_latest_shown_action() {
    let mut engine = Engine::new(start("street-bowl-7000.jsonl.gz").unwrap());
    let game = &mut engine.game;
    game.voice = Voice::Silent;
    game.wait(10);
    game.voice = Voice::Showing;
    let first = game.next_presentation("flight");
    game.wait(32);
    game.wait_for_dice();
    game.wait_for_moments();
    game.wait_for_board();
    game.await_presentation(42);
    let next = game.next_presentation("catch");
    game.await_coach();
    let shown: Vec<_> = engine
        .take_shots()
        .into_iter()
        .map(|shot| shot.said)
        .collect();
    assert_eq!(
        shown,
        [
            Said::Beat(Beat::Wait(32)),
            Said::Beat(Beat::Dice { at_most: None }),
            Said::Beat(Beat::Moments),
            Said::Beat(Beat::Board),
            Said::Beat(Beat::Shown {
                id: first,
                at_most: 42
            }),
            Said::Beat(Beat::Coach { id: next }),
        ]
    );
}

fn shown(engine: &mut Engine) -> Vec<(String, bool)> {
    let mut seen = Vec::new();
    for shot in engine.take_shots() {
        let is_off = shot.game.balls.iter().all(|ball| ball.at.is_none());
        match shot.said {
            Said::Event(Event::CrowdTakesBall(taken)) => seen.push((taken.presentation, is_off)),
            Said::Event(Event::BallFlight(flight)) => seen.push((flight.presentation, is_off)),
            Said::Beat(Beat::Shown { id, .. }) => seen.push((id, is_off)),
            Said::Event(_) | Said::Beat(_) => {}
        }
    }
    seen
}

fn after_throw_in(save: &Match, seed: i64, (from, toward): (Square, Option<Square>)) -> Engine {
    let mut engine = Engine::new(save.clone());
    engine.game.voice = Voice::Showing;
    engine.game.dice = Dice::new(seed);
    let flight = ThrowIn {
        ball: 0,
        toward,
        is_kickoff: false,
    };
    let is_open = throw_in(&mut engine.game, from, flight).is_err();
    assert!(!is_open || toward.is_some());
    engine
}

fn thrown_in(save: &Match, seed: i64) -> Option<Vec<(String, bool)>> {
    let mut engine = after_throw_in(save, seed, (Square::new(1, 0), None));
    let mut told = engine.game.log.iter().map(Event::name);
    (!told.any(|name| name == "crowdTakesBall")).then(|| shown(&mut engine))
}

#[test]
fn the_crowd_is_shown_taking_the_ball_before_every_throw_and_the_record_stays_as_it_was() {
    let save = start("sevens-7000.jsonl.gz").unwrap();
    let flights = (1..40).map(|seed| thrown_in(&save, seed).unwrap());
    let flights: Vec<_> = flights.collect();
    for seen in &flights {
        let moments = seen.chunks(2).count();
        assert!(moments >= 2 && moments.is_multiple_of(2));
        for (place, moment) in seen.chunks(2).enumerate() {
            assert_eq!(moment[0].0, moment[1].0);
            assert_eq!(moment[0].1, place + 1 < moments);
        }
    }
    assert!(flights.iter().any(|seen| seen.len() > 4));
}

fn pickups_after_a_wall(save: &Match, seed: i64) -> Option<usize> {
    let exit = Some(Square::new(-1, 0));
    let mut engine = after_throw_in(save, seed, (Square::new(0, 0), exit));
    let mut lies = exit;
    let mut pickups = 0;
    for shot in engine.take_shots() {
        match shot.said {
            Said::Event(Event::CrowdTakesBall(taken)) => {
                if taken.exit != lies.take() {
                    return None;
                }
                pickups += 1;
            }
            Said::Event(Event::BallFlight(flight)) => lies = Some(flight.to),
            Said::Event(Event::PassFumbled(bounce)) => lies = Some(bounce.bounce_position),
            Said::Event(_) | Said::Beat(_) => {}
        }
    }
    Some(pickups)
}

#[test]
fn every_ball_that_comes_off_a_wall_into_the_crowd_is_shown_flying_there() {
    let save = start("street-bowl-7000.jsonl.gz").unwrap();
    let pickups = (1..300).map(|seed| pickups_after_a_wall(&save, seed).unwrap());
    assert!(pickups.max().unwrap() > 1);
}

#[test]
fn a_new_activation_can_face_the_crowd_again() {
    let mut game = start("street-bowl-7000.jsonl.gz").unwrap();
    game.marks.crowd_rolled_for = Some(game.players.first().unwrap().id);
    reset_activation_marks(&mut game);
    assert_eq!(game.marks.crowd_rolled_for, None);
}

#[test]
fn restoring_a_team_keeps_players_and_card_fields_out_of_the_extra_data() {
    let game = start("street-bowl-7000.jsonl.gz").unwrap();
    let team = game.teams.first().unwrap();
    assert!(!team.rest.contains_key("players"));
    assert!(!team.rest.contains_key("name"));
    assert!(!team.rest.contains_key("id"));
}

#[test]
fn deathbowl_defaults_to_the_arena_with_an_apothecary_but_no_sideline_staff() {
    let format = Format::of(Some(MatchType::Deathbowl), None);
    assert_eq!(format.venue, Venue::Deathbowl);
    assert_eq!(format.layout.venue, format.venue);
    assert_eq!(format.layout.label, "Deathbowl arena");
    assert!(format.rules.staff.has_apothecary);
    assert!(!format.rules.staff.has_assistant_coaches);
    assert!(!format.rules.staff.has_cheerleaders);
}

#[test]
fn the_arms_of_the_arena_allow_a_pass_that_only_grazes_the_corner() {
    let arena = Format::of(Some(MatchType::Deathbowl), None);
    let crosses = |a, b| path_crosses_off_pitch(&arena, a, b);
    assert!(crosses(Square::new(5, 0), Square::new(0, 5)));
    assert!(crosses(Square::new(0, 5), Square::new(5, 0)));
    assert!(!crosses(Square::new(9, 0), Square::new(0, 9)));
    assert!(!crosses(Square::new(10, 0), Square::new(0, 10)));
    assert!(crosses(Square::new(20, 15), Square::new(15, 20)));
}

#[test]
fn dump_off_picks_the_closest_active_teammate_then_the_first_row_and_column() {
    let game = start("street-bowl-7000.jsonl.gz").unwrap();
    let mut roster = game.players.iter().take(6).map(|p| athlete(p, &[]));
    let passer = roster.next().unwrap();
    let mut place = |x, y| {
        let mut player = roster.next().unwrap();
        player.team = passer.team;
        player.at = Some(Square::new(x, y));
        player
    };
    let further = place(2, 2);
    let below = place(3, 5);
    let right = place(5, 3);
    let first = place(4, 3);
    let mut down = place(3, 3);
    down.status = Status::Prone;
    let players = [&passer, &further, &below, &right, &down, &first];
    let choice = dump_off_target(&game.format, &passer, &players).unwrap();
    assert_eq!(choice.receiver, Some(first.id));
    assert_eq!(choice.square, Square::new(4, 3));
}
