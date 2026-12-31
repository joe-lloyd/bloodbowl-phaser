use alloc::{format, string::String, vec::Vec};

use crate::{
    beats::BALL_FLIGHT_MS,
    controllers::{
        ball_movement_controller::{ScatterArgs, scatter},
        kickoff_controller::{CalculateKickDestinationArgs, calculate_kick_destination},
    },
    events::{
        BallFlight, BallHitWall, BallKicked, BallScattered, BallThrownIn, CrowdTakesBall, Event,
        KickoffAirbornePositionChanged, KickoffBallLanding, KickoffSequenceCompleted, PhaseChanged,
        PlayerMoved, SkillTriggered, TouchbackAwarded,
    },
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    kickoff::{
        ball_conditions::kick_lands_as_touchback,
        kickoff_event_manager::{kickoff_pending, open_step, roll_and_resolve},
    },
    managers::ball_paths::{
        KickoffRun, kickoff_on_the_ball_path, kickoff_on_the_ball_reactor, throw_in_directions,
    },
    operations::bounce_operation::{Bounce, Catch, CatchOptions, ball_placed, bounce, catch},
    reel::Beat,
    rules::{
        ball_flight::{
            LastSquareInArgs, RicochetFlight, SettleKickArgs, WallHit, last_square_in,
            leaves_by_wall, ricochet_flight, settle_kick, settle_off_obstacle,
        },
        balls::{ball_on_square, place_ball},
        pitch_squares::{PitchEdge, edge_crossed, is_on_pitch},
        scatter::stepped,
    },
    service::match_start::start_game,
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::{
        kick::{Kick, KickAim, Rehearsal},
        moves::ThrowIn,
        player::Player,
        questions::{Pending, ReactionQuestion, TouchbackPending},
        turn::BallId,
        words::{KickStage, Phase, Status, SubPhase, Weather},
    },
    variants::ThrowInDistance,
};

const KICK_SHOWN_MS: u32 = 900;
const SCATTER_SHOWN_MS: u32 = 10_000;
const SCATTER_READ_MS: u32 = 800;
const LANDING_MS: u32 = 1_000;
const BEFORE_PLACING_MS: u32 = 200;
const KICKED_BALL: BallId = 0;

#[must_use]
pub const fn is_kick_under_way(m: &Match) -> bool {
    m.kick.is_some()
}

pub fn forget_kick(m: &mut Match) -> Flow {
    m.kick = None;
    Ok(())
}

pub fn resume_kick(m: &mut Match) -> Flow {
    run_stages(m)?;
    surface_kick_pending(m);
    Ok(())
}

fn surface_kick_pending(m: &mut Match) {
    if matches!(m.pending, None | Some(Pending::KickoffEvent(_))) {
        m.pending = kickoff_pending(m).or_else(|| touchback_pending(m));
    }
}

fn touchback_pending(m: &Match) -> Option<Pending> {
    let team = m.kick.as_ref()?.touchback_team?;
    Some(Pending::Touchback(TouchbackPending { team }))
}

fn run_stages(m: &mut Match) -> Flow {
    while let Some(stage) = m
        .kick
        .as_ref()
        .filter(|kick| kick.step.is_none())
        .map(|kick| kick.stage)
    {
        match stage {
            KickStage::Reaction => react_to_kick(m)?,
            KickStage::Event => roll_event(m)?,
            KickStage::Coach | KickStage::HighKick => coach_step(m, stage)?,
            KickStage::Scatter => scatter_in_the_wind(m)?,
            KickStage::Landing => land(m)?,
            KickStage::Placing => place(m)?,
            KickStage::Landed => return Ok(()),
        }
    }
    Ok(())
}

fn enter(m: &mut Match, stage: KickStage) {
    if let Some(kick) = &mut m.kick {
        kick.stage = stage;
    }
}

fn coach_step(m: &mut Match, stage: KickStage) -> Flow {
    open_step(m, stage)?;
    if m.kick.as_ref().is_some_and(|kick| kick.step.is_none()) {
        enter(
            m,
            if stage == KickStage::Coach {
                KickStage::HighKick
            } else {
                KickStage::Scatter
            },
        );
    }
    Ok(())
}

fn kicking_team(m: &Match) -> TeamId {
    m.kick
        .as_ref()
        .map_or(TeamId::FIRST, |kick| kick.kicking_team)
}

fn is_touchback(m: &Match) -> bool {
    m.kick.as_ref().is_some_and(|kick| kick.touchback)
}

fn send_ball_to(m: &mut Match, landing: Option<Square>) -> Flow {
    if let Some(kick) = &mut m.kick {
        kick.touchback = landing.is_none();
    }
    place_ball(m, KICKED_BALL, landing)
}

fn change_sub_phase(m: &mut Match, sub_phase: SubPhase) -> Flow {
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::Kickoff,
        sub_phase: Some(sub_phase),
        active_team: None,
    }))
}

fn emit_kicked(m: &mut Match) -> Flow {
    let ball = m.ball_square(KICKED_BALL);
    let aim = m.kick.as_ref().and_then(|kick| kick.aim.as_ref());
    let (player, target_x, target_y) = aim.map_or((PlayerId::NOBODY, 0, 0), |aim| {
        (aim.player.unwrap_or(PlayerId::NOBODY), aim.x, aim.y)
    });
    let (final_x, final_y) = ball.map_or((target_x, target_y), |ball| (ball.column(), ball.row()));
    m.emit(Event::BallKicked(BallKicked {
        player,
        target_x,
        target_y,
        direction: 0,
        distance: 0,
        final_x,
        final_y,
        is_touchback: ball.is_none(),
    }))
}

pub fn kick_ball(m: &mut Match, player: PlayerId, target: Square) -> Flow {
    if is_kick_under_way(m) {
        return Ok(());
    }
    change_sub_phase(m, SubPhase::RollKickoff)?;
    let kicker = m.player(player)?;
    let (kicking_team, use_kick_d3) = (kicker.team, kicker.has(Skill::Kick));
    if use_kick_d3 {
        let effect = "Kick: the ball Deviates only D3 squares";
        m.emit(Event::SkillTriggered(SkillTriggered::of(
            player,
            Skill::Kick,
            effect,
        )))?;
    }
    let result = calculate_kick_destination(
        m,
        CalculateKickDestinationArgs {
            target,
            kicking_team,
            use_kick_d3,
        },
    )?;
    announce_wall_hits(m, &result.wall_hits)?;
    place_ball(
        m,
        KICKED_BALL,
        (!result.is_touchback).then_some(result.final_square),
    )?;
    if result.is_touchback {
        m.emit(Event::Notification("Touchback!".into()))?;
    }
    m.kick = Some(Kick {
        touchback: result.is_touchback,
        aim: Some(KickAim {
            player: Some(player),
            x: target.column(),
            y: target.row(),
        }),
        ..Kick::new(kicking_team, KickStage::Reaction)
    });
    resume_kick(m)
}

#[derive(Clone, Debug, PartialEq)]
pub struct RehearsedKick {
    pub kicking_team: TeamId,
    pub landing: Square,
    pub rehearsal: Rehearsal,
}

pub fn kick_to(m: &mut Match, op: RehearsedKick) -> Flow {
    let RehearsedKick {
        kicking_team,
        landing,
        rehearsal,
    } = op;
    m.kick = Some(Kick {
        aim: Some(KickAim {
            player: None,
            x: landing.column(),
            y: landing.row(),
        }),
        rehearsal: Some(rehearsal),
        ..Kick::new(kicking_team, KickStage::Event)
    });
    place_ball(m, KICKED_BALL, Some(landing))?;
    emit_kicked(m)?;
    resume_kick(m)
}

pub fn automatic_touchback(m: &mut Match, kicking_team: TeamId) -> Flow {
    m.kick = Some(Kick {
        touchback: true,
        ..Kick::new(kicking_team, KickStage::Placing)
    });
    place_ball(m, KICKED_BALL, None)?;
    m.emit(Event::Notification(
        "No kicker on the pitch: Touchback!".into(),
    ))?;
    resume_kick(m)
}

fn react_to_kick(m: &mut Match) -> Flow {
    if !is_touchback(m) {
        resolve_kickoff_on_the_ball(m)?;
    }
    enter(m, KickStage::Event);
    emit_kicked(m)
}

fn roll_event(m: &mut Match) -> Flow {
    m.wait(KICK_SHOWN_MS);
    change_sub_phase(m, SubPhase::ResolveKickoff)?;
    roll_and_resolve(m)?;
    enter(m, KickStage::Coach);
    Ok(())
}

fn on_the_ball_reactor(m: &Match) -> Option<&Player> {
    let kicking = kicking_team(m);
    let opponents: Vec<&Player> = m.squad(kicking).collect();
    let receiving: Vec<&Player> = m.opponents_of(kicking).collect();
    m.ball_square(KICKED_BALL)?;
    kickoff_on_the_ball_reactor(&receiving, &opponents)
}

fn on_the_ball_path(m: &Match, reactor: PlayerId) -> Flow<Vec<Square>> {
    let Some(ball) = m.ball_square(KICKED_BALL) else {
        return Ok(Vec::new());
    };
    let kicking = kicking_team(m);
    let run = KickoffRun {
        players: &m.everyone().collect::<Vec<_>>(),
        opponents: &m.squad(kicking).collect::<Vec<_>>(),
        kicking,
        ball,
    };
    Ok(kickoff_on_the_ball_path(
        &m.format,
        m.player(reactor)?,
        &run,
    ))
}

fn resolve_kickoff_on_the_ball(m: &mut Match) -> Flow {
    let Some(reactor) = on_the_ball_reactor(m) else {
        return Ok(());
    };
    let player = reactor.id;
    let prompt = format!(
        "{} may move up to 3 squares before the Kick-off Event — use On the Ball?",
        reactor.name()
    );
    let question = ReactionQuestion::of(reactor, Skill::OnTheBall, prompt);
    if !m.accepts(question)? {
        return Ok(());
    }
    let path = on_the_ball_path(m, player)?;
    let (Some(from), Some(&end)) = (m.player(player)?.at, path.last()) else {
        return Ok(());
    };
    m.player_mut(player)?.at = Some(end);
    let effect = "On the Ball: receiving-team move before the Kick-off Event";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        player,
        Skill::OnTheBall,
        effect,
    )))?;
    m.emit(Event::PlayerMoved(PlayerMoved::along(
        player,
        (from, end),
        path,
    )))
}

fn scatter_in_the_wind(m: &mut Match) -> Flow {
    let squares = m
        .kick
        .as_mut()
        .map_or(0, |kick| core::mem::take(&mut kick.scatter));
    let squares = usize::try_from(squares).unwrap_or(0);
    if let Some(from) = m.ball_square(KICKED_BALL).filter(|_| squares > 0) {
        scatter_from(m, from, squares)?;
        m.beat(Beat::Dice {
            at_most: Some(SCATTER_SHOWN_MS),
        });
        m.wait(SCATTER_READ_MS);
    }
    if m.ball_square(KICKED_BALL)
        .is_some_and(|at| kick_lands_as_touchback(m, at))
    {
        send_ball_to(m, None)?;
    }
    enter(m, KickStage::Landing);
    Ok(())
}

fn weather_name(weather: Weather) -> String {
    if weather == Weather::Nice {
        "Perfect Conditions".into()
    } else {
        weather.word().into()
    }
}

fn scatter_from(m: &mut Match, from: Square, squares: usize) -> Flow {
    let path = scatter(
        m,
        ScatterArgs {
            position: from,
            roll_type: "Scatter",
            squares,
        },
    )?;
    let mut backwards = path.into_iter().rev();
    let Some(to) = backwards.next() else {
        return fault("Weather scatter produced no path");
    };
    let last_in = backwards.next().unwrap_or(from);
    let settled = settle_kick(
        m,
        SettleKickArgs {
            last_in,
            to,
            kicking_team: kicking_team(m),
        },
    )?;
    announce_wall_hits(m, &settled.wall_hits)?;
    send_ball_to(m, settled.landing)?;
    let reason = format!("Changing Weather: {}", weather_name(m.weather));
    m.emit(Event::BallScattered(BallScattered { from, to, reason }))?;
    match settled.landing {
        Some(at) => {
            let moved = KickoffAirbornePositionChanged {
                x: at.column(),
                y: at.row(),
            };
            m.emit(Event::KickoffAirbornePositionChanged(moved))
        }
        None => Ok(()),
    }
}

fn land(m: &mut Match) -> Flow {
    let landing_square = m.ball_square(KICKED_BALL);
    let is_touchback = is_touchback(m);
    m.emit(Event::KickoffBallLanding(KickoffBallLanding {
        landing_square,
        is_touchback,
    }))?;
    m.wait(LANDING_MS);
    enter(m, KickStage::Placing);
    Ok(())
}

fn place(m: &mut Match) -> Flow {
    change_sub_phase(m, SubPhase::PlaceBall)?;
    m.wait(BEFORE_PLACING_MS);
    m.wait_for_moments();
    enter(m, KickStage::Landed);
    let is_touchback = is_touchback(m);
    m.emit(Event::KickoffSequenceCompleted(KickoffSequenceCompleted {
        is_touchback,
    }))?;
    m.emit(Event::ReadyToStart)?;
    start_game(m, kicking_team(m))?;
    if is_touchback {
        return award_touchback_to_receivers(m);
    }
    match m.ball_square(KICKED_BALL) {
        Some(landing) => bring_down(m, landing),
        None => Ok(()),
    }
}

fn catch_next(m: &mut Match, player: PlayerId, options: CatchOptions) -> Flow {
    m.add_next(move |m| catch(m, Catch::of(player, options)))
}

fn bring_down(m: &mut Match, landing: Square) -> Flow {
    let occupant = m.player_at(landing).map(|player| player.id);
    let Some(catcher) = occupant.or_else(|| diving_catcher_at(m, landing)) else {
        let fall = Bounce {
            is_kickoff: true,
            ball: Some(KICKED_BALL),
            ..Bounce::at(landing)
        };
        return m.add_next(move |m| bounce(m, fall));
    };
    let options = CatchOptions {
        origin: Some(CatchOrigin::KickOff),
        diving_catch: occupant.is_none(),
        landing_position: Some(landing),
        is_kickoff: true,
        ball: Some(KICKED_BALL),
        ..CatchOptions::default()
    };
    catch_next(m, catcher, options)
}

pub fn kickoff_bounce_touchback(m: &mut Match, to: Square) -> Flow<bool> {
    let is_touchback = if is_on_pitch(&m.format, to) {
        m.frame(kicking_team(m))?.in_own_half(to)
    } else {
        edge_crossed(&m.format, to) == PitchEdge::Crowd
    };
    if is_touchback {
        touchback(m)?;
    }
    Ok(is_touchback)
}

fn touchback(m: &mut Match) -> Flow {
    place_ball(m, KICKED_BALL, None)?;
    m.kick
        .get_or_insert_with(|| Kick::new(TeamId::FIRST, KickStage::Landed));
    award_touchback_to_receivers(m)
}

fn announce_wall_hits(m: &mut Match, hits: &[WallHit]) -> Flow {
    for &WallHit {
        from,
        wall,
        to,
        distance,
    } in hits
    {
        m.emit(Event::BallHitWall(BallHitWall {
            from,
            wall,
            to,
            distance,
        }))?;
    }
    Ok(())
}

fn stands_on_pitch(player: &Player) -> bool {
    player.at.is_some() && player.is(Status::Active)
}

fn award_touchback_to_receivers(m: &mut Match) -> Flow {
    let receivers = m
        .active_team
        .filter(|&team| m.squad(team).any(stands_on_pitch));
    if let Some(kick) = &mut m.kick {
        kick.touchback_team = receivers;
    }
    let Some(team) = receivers else {
        return Ok(());
    };
    m.emit(Event::TouchbackAwarded(TouchbackAwarded { team }))?;
    m.emit(Event::Notification(
        "Touchback! Choose any of your players to take the ball.".into(),
    ))
}

pub fn award_touchback(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let team = m.kick.as_ref().and_then(|kick| kick.touchback_team);
    let taker = m.player(player)?;
    let Some(at) = taker
        .at
        .filter(|_| Some(taker.team) == team && taker.is(Status::Active))
    else {
        return Ok(false);
    };
    let notice = format!("{} takes the touchback ball.", taker.name());
    if let Some(kick) = &mut m.kick {
        kick.touchback_team = None;
    }
    if matches!(m.pending, Some(Pending::Touchback(_))) {
        m.pending = None;
    }
    place_ball(m, KICKED_BALL, Some(at))?;
    m.emit(ball_placed(at))?;
    m.emit(Event::Notification(notice))?;
    Ok(true)
}

pub fn throw_in(m: &mut Match, from: Square, flight: ThrowIn) -> Flow {
    match leaves_by_wall(&m.format, from, flight.toward) {
        Some(wall) => ricochet(m, (from, wall), flight),
        None => crowd_throw_in(m, (from, flight.toward), flight.ball),
    }
}

fn throw_in_distance(m: &mut Match) -> Flow<i32> {
    let reason = "Throw-in Distance";
    match m.format.rules.throw_in_distance {
        ThrowInDistance::D6Plus2 => Ok(m.roll_d6(reason, None)?.saturating_add(2)),
        ThrowInDistance::TwoD6 => m.roll_2d6(reason, None),
        ThrowInDistance::D6 => m.roll_d6(reason, None),
    }
}

fn thrown_direction(m: &mut Match, from: Square) -> Flow<Square> {
    let [low, middle, high] = throw_in_directions(&m.format, from);
    Ok(match m.roll_d6("Throw-in Direction", None)? {
        ..=2 => low,
        3 | 4 => middle,
        5.. => high,
    })
}

fn aside(m: &Match, what: &str, from: Square) -> String {
    let Square { x, y } = from;
    format!("{what}-{}-{x}-{y}", m.presentations)
}

fn show_crowd_taking_ball(m: &mut Match, from: Square, exit: Option<Square>) {
    let presentation = aside(m, "crowd-takes-ball", from);
    let taken = CrowdTakesBall {
        from,
        exit,
        presentation: presentation.clone(),
    };
    m.show_only(Event::CrowdTakesBall(taken), presentation);
}

fn show_leaving(m: &mut Match, kind: &str, (from, via, to): (Square, Vec<Square>, Square)) {
    let presentation = aside(m, kind, from);
    let flight = BallFlight {
        kind: kind.into(),
        from: Some(from),
        via,
        to,
        presentation: presentation.clone(),
    };
    m.show_only(Event::BallFlight(flight), presentation);
}

fn crowd_throw_in(m: &mut Match, (from, exit): (Square, Option<Square>), ball: BallId) -> Flow {
    place_ball(m, ball, None)?;
    show_crowd_taking_ball(m, from, exit);
    let dir = thrown_direction(m, from)?;
    let distance = throw_in_distance(m)?;
    let steps = distance.saturating_sub(1);
    let landing = stepped(from, dir, steps);
    if is_on_pitch(&m.format, landing) {
        let to = settle_off_obstacle(m, landing)?;
        return place_thrown_in(m, ball, BallThrownIn { from, to, distance });
    }
    let last_in = last_square_in(&m.format, LastSquareInArgs { from, dir, steps });
    let beyond = last_in.plus(dir);
    if let Some(wall) = leaves_by_wall(&m.format, last_in, Some(beyond)) {
        return ricochet(
            m,
            (last_in, wall),
            ThrowIn {
                ball,
                toward: None,
                is_kickoff: false,
            },
        );
    }
    show_leaving(m, "throw-in", (from, Vec::new(), beyond));
    m.emit(Event::Notification("Thrown out again!".into()))?;
    crowd_throw_in(m, (last_in, Some(beyond)), ball)
}

fn present_ball_flight(
    m: &mut Match,
    kind: &str,
    (from, via, to): (Square, Vec<Square>, Square),
) -> Flow {
    let presentation = m.next_presentation("ball-flight");
    m.emit(Event::BallFlight(BallFlight {
        kind: kind.into(),
        from: Some(from),
        via,
        to,
        presentation,
    }))?;
    m.await_presentation(BALL_FLIGHT_MS);
    Ok(())
}

fn turning_points(hits: &[WallHit]) -> Vec<Square> {
    hits.iter()
        .flat_map(|hit| [hit.from, hit.wall])
        .skip(1)
        .collect()
}

fn ricochet(m: &mut Match, (from, wall): (Square, Square), flight: ThrowIn) -> Flow {
    let ThrowIn {
        ball, is_kickoff, ..
    } = flight;
    let (landing, hits) = match ricochet_flight(m, from, wall)? {
        RicochetFlight::Landed { landing, hits } => (landing, hits),
        RicochetFlight::Crowd {
            last_in,
            exit,
            hits,
        } => {
            announce_wall_hits(m, &hits)?;
            if is_kickoff {
                return touchback(m);
            }
            place_ball(m, ball, None)?;
            show_leaving(m, "ricochet", (from, turning_points(&hits), exit));
            return crowd_throw_in(m, (last_in, Some(exit)), ball);
        }
    };
    announce_wall_hits(m, &hits)?;
    let to = settle_off_obstacle(m, landing)?;
    present_ball_flight(m, "ricochet", (from, turning_points(&hits), to))?;
    if is_kickoff && kickoff_bounce_touchback(m, to)? {
        return Ok(());
    }
    place_ball(m, ball, Some(to))?;
    m.emit(ball_placed(to))?;
    let Some(catcher) = m.player_at(to).map(|player| player.id) else {
        let fall = Bounce {
            is_kickoff,
            ball: Some(ball),
            ..Bounce::at(to)
        };
        return m.add_next(move |m| bounce(m, fall));
    };
    let origin = Some(CatchOrigin::Bounce);
    catch_next(
        m,
        catcher,
        CatchOptions {
            origin,
            is_kickoff,
            ball: Some(ball),
            ..CatchOptions::default()
        },
    )
}

fn place_thrown_in(m: &mut Match, ball: BallId, thrown: BallThrownIn) -> Flow {
    let (from, landing) = (thrown.from, thrown.to);
    place_ball(m, ball, Some(landing))?;
    m.emit(Event::BallThrownIn(thrown))?;
    present_ball_flight(m, "throw-in", (from, Vec::new(), landing))?;
    m.emit(ball_placed(landing))?;
    let options = CatchOptions {
        origin: Some(CatchOrigin::ThrowIn),
        ball: Some(ball),
        ..CatchOptions::default()
    };
    if let Some(occupant) = m.player_at(landing).map(|player| player.id) {
        return catch_next(m, occupant, options);
    }
    match diving_catcher_at(m, landing) {
        Some(diver) => {
            let dive = CatchOptions {
                diving_catch: true,
                landing_position: Some(landing),
                ..options
            };
            catch_next(m, diver, dive)
        }
        None => Ok(()),
    }
}

fn diving_catcher_at(m: &Match, landing: Square) -> Option<PlayerId> {
    let can_dive = |player: &&Player| {
        stands_on_pitch(player)
            && player.has(Skill::DivingCatch)
            && player.at.is_some_and(|at| at.is_beside(landing))
    };
    let divers = m.everyone().filter(can_dive);
    divers
        .min_by_key(|player| player.at.map(|at| (at.y, at.x)))
        .map(|player| player.id)
}

#[must_use]
pub fn has_ball(m: &Match, player: &Player) -> bool {
    ball_on_square(m, player.at)
}
