use alloc::{format, vec, vec::Vec};

use crate::{
    commands::SwoopFacing,
    controllers::{
        ball_movement_controller,
        catch_controller::count_marking_opponents,
        pass_controller::{
            AccuracyTest, MeasureRangeArgs, TestAccuracyArgs, ThrowName, measure_range,
            test_accuracy,
        },
    },
    events::{
        CasualtyCause, Event, PlayerMoved, PlayerPushedIntoWall, PlayerThrowGesture, RerollUsed,
        SkillTriggered, ThrowTeammateLanded,
    },
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::match_inducements::trapdoor_opens,
    json::Json,
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{Bounce, bounce},
        crowd_injury_operation::{CrowdFall, CrowdInjury, Trapdoor, crowd_injury},
        injury_operation::{Injury, injury},
        knock_down::{bounce_if_ball_under, knock_down_player},
        team_mate_scatter::{TeamMateThrow, team_mate_scatter},
        throw_in_template::template_direction,
        thrown_into_obstacles::{
            WallStrike, clear_of_obstacles, clear_of_stalls, first_wall_on_path, push_off_wall,
        },
    },
    reel::Beat,
    rolls::{Check, Checked},
    rules::{
        balls::{ground_ball, resting_ball},
        pitch_squares::{is_on_pitch, obstacle_kind_at},
        player_location::{PlayerDestination, SewerFall, drop_into_sewer_pit, move_player_to_box},
        scatter::scatter_path,
        throw_teammate::{
            fails_landing_outright, is_throw_teammate_in_range, is_throwable_mate,
            swoop_facing_index,
        },
        weather::weather_effects,
    },
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        questions::RerollSource,
        words::{Injury as Harm, Phase, Stat, Status, TeamMateMode},
    },
    variants::{Format, ObstacleKind},
};

const THROW_ANNOUNCED_MS: u32 = 600;
const FLIGHT_SHOWN_MS: u32 = 12_000;
const CRASH_IMPACT_MS: u32 = 350;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ThrowTeammate {
    pub thrower: PlayerId,
    pub teammate: PlayerId,
    pub aim: Square,
    pub mode: TeamMateMode,
    pub swoop_facing: Option<SwoopFacing>,
}

#[derive(Clone, Copy)]
struct ThrownFlight {
    landing: Square,
    last_on_pitch: Square,
    swooped: bool,
    wall: Option<Square>,
}

#[derive(Clone, Copy)]
struct Launch {
    from: Square,
    superb_throw: bool,
    flight: ThrownFlight,
}

#[derive(Clone, Copy)]
struct Arrival {
    landing: Square,
    last_on_pitch: Square,
    carries_ball: bool,
    occupant: Option<PlayerId>,
    superb_throw: bool,
    swooped: bool,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Hunger {
    Eaten,
    Squirmed,
    Thrown,
}

fn swoop_path(format: &Format, from: Square, (direction, distance): (Square, i32)) -> Vec<Square> {
    let mut path = Vec::new();
    let mut at = from;
    for _ in 0..distance {
        if !is_on_pitch(format, at) {
            break;
        }
        at = at.plus(direction);
        path.push(at);
    }
    path
}

fn flight_along(format: &Format, start: Square, path: &[Square]) -> ThrownFlight {
    if let Some(WallStrike { before, wall }) = first_wall_on_path(format, start, path) {
        return ThrownFlight {
            landing: before,
            last_on_pitch: before,
            swooped: false,
            wall: Some(wall),
        };
    }
    let landing = path.last().copied().unwrap_or(start);
    let before = path.iter().rev().nth(1).copied().unwrap_or(start);
    let last_on_pitch = if is_on_pitch(format, landing) {
        landing
    } else {
        before
    };
    ThrownFlight {
        landing,
        last_on_pitch,
        swooped: false,
        wall: None,
    }
}

fn is_lethal_flight(teammate: &Player, occupant: &Player) -> bool {
    teammate.has(Skill::LethalFlight)
        && teammate.has(Skill::RightStuff)
        && occupant.team != teammate.team
}

const fn trait_of(mode: TeamMateMode) -> Skill {
    match mode {
        TeamMateMode::Kick => Skill::KickTeamMate,
        TeamMateMode::Throw => Skill::ThrowTeamMate,
    }
}

pub fn throw_teammate(m: &mut Match, op: ThrowTeammate) -> Flow {
    let ThrowTeammate {
        thrower,
        teammate,
        mode,
        ..
    } = op;
    let Some((from, at)) = m.player(thrower)?.at.zip(m.player(teammate)?.at) else {
        return Ok(());
    };
    m.commit_action(thrower)?;
    let hurler = m.player(thrower)?;
    if !hurler.is(Status::Active) || !hurler.has(trait_of(mode)) {
        return Ok(());
    }
    if let Some(refusal) = throw_refusal(&m.format, op, (hurler, m.player(teammate)?)) {
        return m.emit(Event::Notification(refusal.into()));
    }
    announce(m, op, from)?;
    m.let_caller_finish()?;
    m.wait(THROW_ANNOUNCED_MS);
    let test = match always_hungry(m, op)? {
        Hunger::Eaten => return Ok(()),
        Hunger::Squirmed => AccuracyTest {
            accurate: false,
            fumbled: true,
        },
        Hunger::Thrown => passing_test(m, op, from)?,
    };
    if test.fumbled && mode == TeamMateMode::Kick {
        return fumble_kick(m, op);
    }
    let flight = if test.fumbled {
        drop_mate(m, op, from)?
    } else {
        landing_square(m, op, test)?
    };
    throw_to(
        m,
        op,
        Launch {
            from: at,
            superb_throw: test.accurate,
            flight,
        },
    )
}

fn throw_refusal(
    format: &Format,
    op: ThrowTeammate,
    (thrower, teammate): (&Player, &Player),
) -> Option<&'static str> {
    if !is_throwable_mate(thrower, teammate) {
        return Some("That team-mate cannot be thrown (needs Right Stuff and ST 3 or less)!");
    }
    let (from, at) = thrower.at.zip(teammate.at)?;
    if !from.is_beside(at) {
        return Some("The team-mate must be adjacent to be thrown!");
    }
    (!is_throw_teammate_in_range(format, from, op.aim))
        .then_some("Out of range — a team-mate can only be thrown to Quick or Short range!")
}

fn announce(m: &mut Match, op: ThrowTeammate, from: Square) -> Flow {
    let ThrowTeammate {
        thrower,
        teammate,
        aim,
        mode,
        ..
    } = op;
    let (hurler, name) = (m.player(thrower)?.name(), m.player(teammate)?.name());
    let (verb, noun, done) = match mode {
        TeamMateMode::Kick => ("kicks", "Kick", "kicked"),
        TeamMateMode::Throw => ("throws", "Throw", "thrown"),
    };
    let notice = format!("{hurler} {verb} {name}!");
    let triggers = vec![
        SkillTriggered::of(thrower, trait_of(mode), format!("{noun} Team-mate: {name}")),
        SkillTriggered::of(
            teammate,
            Skill::RightStuff,
            format!("Right Stuff: {name} is {done}"),
        ),
    ];
    m.emit(Event::Notification(notice))?;
    m.announce(triggers)?;
    let dir = if aim.x >= from.x { 1 } else { -1 };
    m.emit(Event::PlayerThrowGesture(PlayerThrowGesture {
        player: thrower,
        mode,
        dir,
    }))
}

fn always_hungry(m: &mut Match, op: ThrowTeammate) -> Flow<Hunger> {
    let ThrowTeammate {
        thrower, teammate, ..
    } = op;
    let hurler = m.player(thrower)?;
    let team = Some(hurler.team);
    if !hurler.has(Skill::AlwaysHungry) || m.roll_d6("Always Hungry", team)? != 1 {
        return Ok(Hunger::Thrown);
    }
    let (eater, snack) = (
        m.player(thrower)?.card.name.clone(),
        m.player(teammate)?.card.name.clone(),
    );
    let effect = format!("{eater} tries to eat {snack}!");
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        thrower,
        Skill::AlwaysHungry,
        effect,
    )))?;
    if m.roll_d6("Always Hungry (Eat)", team)? != 1 {
        m.emit(Event::Notification(format!(
            "{snack} squirms free — Fumbled Throw!"
        )))?;
        return Ok(Hunger::Squirmed);
    }
    m.emit(Event::Notification(format!("{eater} EATS {snack}!")))?;
    let had_ball = bounce_if_ball_under(m, teammate)?;
    m.player_mut(teammate)?.injuries.push(Harm::Dead);
    move_player_to_box(m, teammate, PlayerDestination::Dead)?;
    finish_landing(m, op, had_ball.then_some("Ate Team-mate"))?;
    Ok(Hunger::Eaten)
}

fn passing_test(m: &mut Match, op: ThrowTeammate, from: Square) -> Flow<AccuracyTest> {
    let ThrowTeammate {
        thrower, aim, mode, ..
    } = op;
    let hurler = m.player(thrower)?;
    let opponents: Vec<&Player> = m.opponents_of(hurler.team).collect();
    let marking_opponents = count_marking_opponents(from, &opponents);
    let pass_range = measure_range(
        &m.format,
        MeasureRangeArgs {
            from,
            to: aim,
            hail_mary: false,
        },
    );
    let roll_name = match mode {
        TeamMateMode::Throw => ThrowName::ThrowTeamMate,
        TeamMateMode::Kick => ThrowName::KickTeamMate,
    };
    let is_strong = hurler.has(Skill::StrongArm);
    if is_strong {
        let effect = format!("Strong Arm: +1 to the {roll_name} roll");
        m.emit(Event::SkillTriggered(SkillTriggered::of(
            thrower,
            Skill::StrongArm,
            effect,
        )))?;
    }
    let extra_modifier = i32::from(is_strong) + weather_effects(m.weather).passing_ability;
    test_accuracy(
        m,
        TestAccuracyArgs {
            player: thrower,
            pass_range,
            marking_opponents,
            extra_modifier,
            roll_name,
        },
    )
}

fn fumble_kick(m: &mut Match, op: ThrowTeammate) -> Flow {
    let player = op.teammate;
    let notice = format!(
        "Fumbled kick! {} is removed and injured.",
        m.player(player)?.name()
    );
    m.emit(Event::Notification(notice))?;
    let carried_ball = bounce_if_ball_under(m, player)?;
    let fallen = m.player_mut(player)?;
    fallen.at = None;
    fallen.status = Status::Prone;
    m.run_to_rest(move |m| {
        injury(
            m,
            Injury {
                stunned_is_knocked_out: true,
                ..Injury::of(player)
            },
        )
    })?;
    finish_landing(m, op, carried_ball.then_some("Fumbled Kick Team-mate"))
}

fn drop_mate(m: &mut Match, op: ThrowTeammate, from: Square) -> Flow<ThrownFlight> {
    let notice = format!(
        "Fumbled throw! {} is dropped and bounces.",
        m.player(op.teammate)?.name()
    );
    m.emit(Event::Notification(notice))?;
    let landing = ball_movement_controller::bounce(m, from)?;
    Ok(ThrownFlight {
        landing,
        last_on_pitch: from,
        swooped: false,
        wall: None,
    })
}

fn landing_square(m: &mut Match, op: ThrowTeammate, test: AccuracyTest) -> Flow<ThrownFlight> {
    let ThrowTeammate {
        thrower,
        teammate,
        aim,
        swoop_facing,
        ..
    } = op;
    let Some(facing) = swoop_facing else {
        let launch = TeamMateThrow {
            thrower,
            teammate,
            aim,
            superb_throw: test.accurate,
        };
        let directions = team_mate_scatter(m, launch)?;
        return Ok(flight_along(
            &m.format,
            aim,
            &scatter_path(&m.format, aim, &directions)?,
        ));
    };
    let team = Some(m.player(teammate)?.team);
    let effect = format!("Swoop: travels by the Throw-in Template facing {facing}");
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        teammate,
        Skill::Swoop,
        effect,
    )))?;
    let roll = m.roll_d6("Swoop Direction", team)?;
    let distance = m.roll_d6("Swoop Distance", team)?;
    let Some(direction) = template_direction(swoop_facing_index(facing), roll) else {
        return fault(format!("No Swoop direction for roll {roll}"));
    };
    let path = swoop_path(&m.format, aim, (direction, distance));
    Ok(ThrownFlight {
        swooped: true,
        ..flight_along(&m.format, aim, &path)
    })
}

fn throw_to(m: &mut Match, op: ThrowTeammate, launch: Launch) -> Flow {
    let Launch {
        from,
        superb_throw,
        flight,
    } = launch;
    let ThrownFlight {
        landing,
        last_on_pitch,
        swooped,
        wall,
    } = flight;
    let strike = wall.map(|wall| WallStrike {
        before: landing,
        wall,
    });
    let (landing, does_stop) = match strike {
        None => (clear_of_stalls(&m.format, landing), false),
        Some(strike) if does_hit_the_wall(m, op.teammate, strike)? => {
            (clear_of_stalls(&m.format, landing), true)
        }
        Some(strike) => (push_off_wall(m, strike)?, false),
    };
    let carries_ball = ground_ball(m) == Some(from);
    let occupant = fly(
        m,
        op.teammate,
        Hop {
            from,
            landing,
            carries_ball,
        },
    )?;
    let arrival = Arrival {
        landing,
        last_on_pitch,
        carries_ball,
        occupant,
        superb_throw,
        swooped,
    };
    if does_stop && occupant.is_none() {
        knocked_down_at_wall(m, op, arrival)
    } else {
        resolve_landing(m, op, arrival)
    }
}

fn does_hit_the_wall(m: &mut Match, teammate: PlayerId, strike: WallStrike) -> Flow<bool> {
    let team = m.player(teammate)?.team;
    let fell = m.roll_d6("Thrown into the Wall", Some(team))? < 6;
    m.emit(Event::PlayerPushedIntoWall(PlayerPushedIntoWall {
        player: teammate,
        square: strike.before,
        wall: strike.wall,
        fell,
    }))?;
    Ok(fell)
}

fn knocked_down_at_wall(m: &mut Match, op: ThrowTeammate, arrival: Arrival) -> Flow {
    let armour_modifier = m.format.rules.armour.wall_push;
    crumple(
        m,
        Armour {
            armour_modifier,
            ..Armour::of(op.teammate)
        },
    )?;
    finish_landing(m, op, arrival.carries_ball.then_some("Thrown into a wall"))
}

fn crumple(m: &mut Match, hit: Armour) -> Flow {
    knock_down_player(m, hit.player)?;
    bounce_if_ball_under(m, hit.player)?;
    m.add_next(move |m| armour(m, hit))
}

fn drop_into_pit(m: &mut Match, op: ThrowTeammate, arrival: Arrival) -> Flow {
    let Arrival {
        landing: pit,
        carries_ball,
        ..
    } = arrival;
    let from = m.player(op.teammate)?.at.unwrap_or(pit);
    drop_into_sewer_pit(m, op.teammate, SewerFall { from, pit })?;
    if carries_ball {
        let ball = resting_ball(m, from);
        m.place_ball(ball, pit)?;
        m.add_next(move |m| {
            bounce(
                m,
                Bounce {
                    ball: Some(ball),
                    ..Bounce::at(pit)
                },
            )
        })?;
    }
    finish_landing(m, op, carries_ball.then_some("Fell into a Sewer Pit"))
}

fn resolve_landing(m: &mut Match, op: ThrowTeammate, arrival: Arrival) -> Flow {
    let Arrival {
        landing,
        last_on_pitch,
        carries_ball,
        occupant,
        ..
    } = arrival;
    let teammate = op.teammate;
    if !is_on_pitch(&m.format, landing) {
        return land_in_crowd(
            m,
            teammate,
            Exit {
                square: last_on_pitch,
                carries_ball,
            },
        );
    }
    if obstacle_kind_at(&m.format, landing) == Some(ObstacleKind::SewerPit) {
        return drop_into_pit(m, op, arrival);
    }
    if let Some(occupant) = occupant.filter(|&occupant| occupant != teammate) {
        let first = Crash {
            occupant,
            square: landing,
            carries_ball,
        };
        m.beat(Beat::HoldExits);
        crash(m, op, first)?;
        m.beat(Beat::ReleaseExits);
        return Ok(());
    }
    if trapdoor_opens(m, teammate, landing)? {
        m.player_mut(teammate)?.at = None;
        let trapdoor = Some(Trapdoor {
            carried_ball: carries_ball,
        });
        let fall = CrowdFall {
            trapdoor,
            ..CrowdFall::default()
        };
        m.add_next(move |m| {
            crowd_injury(
                m,
                CrowdInjury {
                    player: teammate,
                    exit_square: landing,
                    fall,
                },
            )
        })?;
        return finish_landing(m, op, Some("Fell through a Trapdoor"));
    }
    land(m, op, arrival)
}

#[derive(Clone, Copy)]
struct Hop {
    from: Square,
    landing: Square,
    carries_ball: bool,
}

fn fly(m: &mut Match, teammate: PlayerId, hop: Hop) -> Flow<Option<PlayerId>> {
    let Hop {
        from,
        landing,
        carries_ball,
    } = hop;
    let occupant = m.player_at(landing).map(|player| player.id);
    m.player_mut(teammate)?.at = Some(landing);
    if carries_ball {
        m.place_ball(resting_ball(m, from), landing)?;
    }
    let presentation_id = Some(m.next_presentation("teammate-flight"));
    m.emit(Event::PlayerMoved(PlayerMoved {
        presentation_id,
        thrown: Some(true),
        ball_from: carries_ball.then_some(from),
        ball_path: carries_ball.then(|| vec![landing]),
        ..PlayerMoved::along(teammate, (from, landing), vec![landing])
    }))?;
    m.await_presentation(FLIGHT_SHOWN_MS);
    Ok(occupant)
}

#[derive(Clone, Copy)]
struct Crash {
    occupant: PlayerId,
    square: Square,
    carries_ball: bool,
}

fn crash(m: &mut Match, op: ThrowTeammate, first: Crash) -> Flow {
    let teammate = op.teammate;
    let mut does_turn_over = first.carries_ball;
    let mut next = Some(first);
    while let Some(hit) = next {
        does_turn_over |= Some(m.player(hit.occupant)?.team) == m.active_team;
        if !strike_down(m, teammate, hit)? {
            return Ok(());
        }
        m.wait_for_moments();
        let Crash {
            square: from,
            carries_ball,
            ..
        } = hit;
        let landing = ball_movement_controller::bounce(m, from)?;
        let square = clear_of_obstacles(&m.format, landing);
        let occupant = fly(
            m,
            teammate,
            Hop {
                from,
                landing: square,
                carries_ball,
            },
        )?;
        if !is_on_pitch(&m.format, square) {
            return land_in_crowd(
                m,
                teammate,
                Exit {
                    square: from,
                    carries_ball,
                },
            );
        }
        next = occupant
            .filter(|&occupant| occupant != teammate)
            .map(|occupant| Crash {
                occupant,
                square,
                carries_ball,
            });
    }
    crumple(m, Armour::of(teammate))?;
    finish_landing(m, op, does_turn_over.then_some("Thrown player crashed"))
}

fn strike_down(m: &mut Match, teammate: PlayerId, hit: Crash) -> Flow<bool> {
    let Crash {
        occupant,
        square,
        carries_ball,
    } = hit;
    let (thrown, struck) = (m.player(teammate)?, m.player(occupant)?);
    let notice = format!("{} crashes into {}!", thrown.name(), struck.name());
    let caused_by = is_lethal_flight(thrown, struck).then_some(teammate);
    m.emit(Event::Notification(notice))?;
    let does_drop_ball = !carries_ball && ground_ball(m) == Some(square);
    m.player_mut(teammate)?.at = None;
    knock_down_player(m, occupant)?;
    m.wait(CRASH_IMPACT_MS);
    let hurt = Armour {
        caused_by,
        cause: CasualtyCause::LethalFlight,
        ..Armour::of(occupant)
    };
    m.run_to_rest(move |m| armour(m, hurt))?;
    if does_drop_ball {
        m.run_to_rest(move |m| bounce(m, Bounce::at(square)))?;
    }
    Ok(!does_drop_ball || m.phase == Phase::Play)
}

#[derive(Clone, Copy)]
struct Exit {
    square: Square,
    carries_ball: bool,
}

fn land_in_crowd(m: &mut Match, teammate: PlayerId, exit: Exit) -> Flow {
    let Exit {
        square: exit_square,
        carries_ball,
    } = exit;
    let ball = resting_ball(m, m.player(teammate)?.at);
    m.player_mut(teammate)?.at = None;
    if carries_ball {
        m.place_ball(ball, exit_square)?;
    }
    let fall = CrowdFall {
        is_turnover: true,
        carried_ball: Some(carries_ball),
        ..CrowdFall::default()
    };
    m.add_next(move |m| {
        crowd_injury(
            m,
            CrowdInjury {
                player: teammate,
                exit_square,
                fall,
            },
        )
    })
}

fn land(m: &mut Match, op: ThrowTeammate, arrival: Arrival) -> Flow {
    let teammate = op.teammate;
    let is_down = fails_landing_outright(m.player(teammate)?);
    if is_down {
        let name = m.player(teammate)?.name();
        let notice = format!("{name} was thrown while down and cannot land on their feet!");
        m.emit(Event::Notification(notice))?;
    }
    if !is_down && lands_on_feet(m, teammate, arrival)? {
        if !arrival.carries_ball {
            bounce_if_ball_under(m, teammate)?;
        }
        return land_safely(m, op, arrival);
    }
    let notice = format!("{} fails to land and is Prone!", m.player(teammate)?.name());
    m.emit(Event::Notification(notice))?;
    crumple(m, Armour::of(teammate))?;
    finish_landing(
        m,
        op,
        arrival.carries_ball.then_some("Thrown player landed Prone"),
    )
}

fn roll_landing(m: &mut Match, teammate: PlayerId, arrival: Arrival) -> Flow<Checked> {
    let lander = m.player(teammate)?;
    let opponents: Vec<&Player> = m.opponents_of(lander.team).collect();
    let markers = count_marking_opponents(arrival.landing, &opponents);
    let (name, team) = (lander.card.name.clone(), lander.team);
    let check = Check {
        reason: "Landing",
        target: lander.stats.get(Stat::Ag),
        modifier: -i32::from(!arrival.superb_throw) - markers,
        player: Some(&name),
        team: Some(team),
    };
    m.roll_skill_check(check)
}

fn lands_on_feet(m: &mut Match, teammate: PlayerId, arrival: Arrival) -> Flow<bool> {
    let first = roll_landing(m, teammate, arrival)?;
    if first.success || !arrival.swooped {
        return Ok(first.success);
    }
    let effect = "Swoop: re-rolls the landing";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        teammate,
        Skill::Swoop,
        effect,
    )))?;
    let second = roll_landing(m, teammate, arrival)?;
    m.emit(Event::RerollUsed(RerollUsed {
        player: teammate,
        source: RerollSource::Skill,
        roll_kind: "landing".into(),
        skill: Some(Skill::Swoop.word().into()),
        before: Json::Whole(first.roll.into()),
        after: Json::Whole(second.roll.into()),
    }))?;
    Ok(second.success)
}

fn land_safely(m: &mut Match, op: ThrowTeammate, arrival: Arrival) -> Flow {
    let ThrowTeammate {
        thrower,
        teammate: thrown,
        ..
    } = op;
    let notice = format!("{} lands safely!", m.player(thrown)?.name());
    m.emit(Event::Notification(notice))?;
    let superb_throw = arrival.superb_throw;
    m.emit(Event::ThrowTeammateLanded(ThrowTeammateLanded {
        thrower,
        thrown,
        safe_landing: true,
        superb_throw,
    }))?;
    m.emit_status(thrown)?;
    if arrival.carries_ball && m.check_for_touchdown(thrown)? {
        return Ok(());
    }
    m.add(move |m| m.finish_activation(thrower))
}

fn finish_landing(m: &mut Match, op: ThrowTeammate, turnover: Option<&str>) -> Flow {
    match turnover {
        Some(reason) => m.trigger_turnover(reason),
        None => m.add(move |m| m.finish_activation(op.thrower)),
    }
}
