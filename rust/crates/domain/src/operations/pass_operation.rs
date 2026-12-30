use alloc::{format, vec::Vec};

use crate::{
    controllers::{
        catch_controller::count_marking_opponents,
        pass_controller::{
            AttemptPassArgs, MeasureRangeArgs, PassResult, PassType, attempt_pass, measure_range,
            scatter_pass, settle_landing,
        },
    },
    events::{Event, PassAction, PassIntercepted, SkillTriggered},
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::{
        match_inducements::{OfferMeasureArgs, holds_measure, offer_measure},
        souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    },
    kickoff::ball_conditions::pass_modifier,
    operations::{
        bounce_operation::{
            Bounce, Catch, CatchOptions, CatchPass, bounce, catch, opponents_nearby,
        },
        interference::{Interference, resolve_interception},
        on_the_ball::resolve_on_the_ball,
        pass_flight::PassFlight,
    },
    rules::{
        ball_flight::settle_off_obstacle,
        balls::{ball_square, place_ball, resting_ball},
        pitch_squares::{is_on_pitch, is_wall_square},
        ricochet_pass::{RicochetPathArgs, ricochet_drop, ricochet_path},
    },
    skill::Skill,
    skills::{
        contexts::{CatchOrigin, PassDeclaredContext, PassResultContext},
        folds::{Involved, fold_pass_declared, fold_pass_result, gather_participants},
    },
    square::Square,
    state::{
        inducements::Measure,
        moves::ThrowIn,
        player::Player,
        turn::BallId,
        words::{Phase, Status},
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FinishPassActivation {
    pub passer: PlayerId,
    pub give_and_go_exempt: bool,
    pub ball: BallId,
}

fn is_ball_lost(m: &Match, passer: &Player, ball: BallId) -> bool {
    let holder = ball_square(m, ball).and_then(|at| m.player_at(at));
    m.phase == Phase::Play
        && !holder.is_some_and(|holder| holder.team == passer.team && holder.is(Status::Active))
}

pub fn finish_pass_activation(m: &mut Match, op: FinishPassActivation) -> Flow {
    let FinishPassActivation {
        passer,
        give_and_go_exempt,
        ball,
    } = op;
    if is_ball_lost(m, m.player(passer)?, ball) {
        m.trigger_turnover("Pass not caught")?;
    }
    if m.turns.turnover {
        return m.finish_activation(passer);
    }
    if m.active
        .as_ref()
        .is_none_or(|active| active.player != passer)
    {
        return Ok(());
    }
    if !give_and_go_exempt {
        return m.finish_activation(passer);
    }
    let effect = format!(
        "Give and Go: {} may continue moving",
        m.player(passer)?.name()
    );
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        passer,
        Skill::GiveAndGo,
        effect,
    )))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pass {
    pub passer: PlayerId,
    pub target: Square,
    pub hail_mary: bool,
}

#[derive(Clone, Copy)]
struct Throw {
    passer: PlayerId,
    from: Square,
    target: Square,
    hail_mary: bool,
    ball: BallId,
    marking: i32,
    pass_type: PassType,
    set_piece: bool,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Outcome {
    Thrown,
    Over,
}

fn aim(m: &Match, op: Pass) -> Flow<Option<Throw>> {
    let Pass {
        passer,
        target,
        hail_mary,
    } = op;
    let thrower = m.player(passer)?;
    let opponents: Vec<&Player> = m.opponents_of(thrower.team).collect();
    Ok(thrower.at.map(|from| Throw {
        passer,
        from,
        target,
        hail_mary,
        ball: resting_ball(m, from),
        marking: count_marking_opponents(from, &opponents),
        pass_type: measure_range(
            &m.format,
            MeasureRangeArgs {
                from,
                to: target,
                hail_mary,
            },
        )
        .kind,
        set_piece: false,
    }))
}

pub fn pass(m: &mut Match, op: Pass) -> Flow {
    let Some(throw) = aim(m, op)? else {
        return Ok(());
    };
    m.commit_action(op.passer)?;
    let target_player = m
        .teammates_of(op.passer)
        .find(|mate| mate.at == Some(op.target))
        .map(|mate| mate.id);
    resolve_on_the_ball(m, op.passer, op.target)?;
    m.let_caller_finish()?;
    let ctx = declare_pass(m, throw, target_player)?;
    if ctx.refused {
        let notice = format!(
            "{} refuses to throw to that team-mate!",
            m.player(op.passer)?.name()
        );
        m.emit(Event::Notification(notice))?;
        return m.finish_activation(op.passer);
    }
    let throw = Throw {
        set_piece: is_set_piece_used(m, throw)?,
        ..throw
    };
    let result = roll_pass(m, throw, ctx.modifiers)?;
    if throw_ball(m, throw, Thrown { result, ctx: &ctx })? == Outcome::Over {
        return Ok(());
    }
    let has_give_and_go = m.player(op.passer)?.has(Skill::GiveAndGo);
    let give_and_go_exempt = has_give_and_go && result.pass_type == PassType::QuickPass;
    let finish = FinishPassActivation {
        passer: op.passer,
        give_and_go_exempt,
        ball: throw.ball,
    };
    m.add(move |m| finish_pass_activation(m, finish))
}

fn declare_pass(
    m: &mut Match,
    throw: Throw,
    target_player: Option<PlayerId>,
) -> Flow<PassDeclaredContext> {
    let Throw {
        passer,
        from,
        hail_mary,
        marking,
        pass_type,
        ..
    } = throw;
    let mut ctx = PassDeclaredContext {
        player: passer,
        pass_type: pass_type.word().into(),
        hail_mary,
        marking,
        modifiers: pass_modifier(m, pass_type) + souvenir_modifier(m, passer, SouvenirRoll::Pass),
        target_player,
        refused: false,
        suppress_interception: false,
        cloud_burster: false,
        triggers: Vec::new(),
    };
    let near = opponents_nearby(m, m.player(passer)?.team, from);
    fold_pass_declared(
        m,
        &gather_participants(
            m,
            Involved {
                actor: passer,
                target: None,
                others: &near,
            },
        ),
        &mut ctx,
    )?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    Ok(ctx)
}

fn is_set_piece_used(m: &mut Match, throw: Throw) -> Flow<bool> {
    let passer = m.player(throw.passer)?;
    let (team, measure) = (passer.team, Measure::SetPiece);
    if throw.hail_mary || !holds_measure(m, team, measure) {
        return Ok(false);
    }
    let name = passer.name();
    let prompt = format!("Use Set Piece? {name}'s Pass is Accurate on a 2+ and caught on a 2+.");
    offer_measure(
        m,
        OfferMeasureArgs {
            team,
            player: throw.passer,
            measure,
            prompt,
        },
    )
}

fn roll_pass(m: &mut Match, throw: Throw, extra_modifier: i32) -> Flow<PassResult> {
    let Throw {
        passer: player,
        from,
        target: to,
        hail_mary,
        marking: marking_opponents,
        set_piece,
        ..
    } = throw;
    attempt_pass(
        m,
        AttemptPassArgs {
            player,
            from,
            to,
            marking_opponents,
            extra_modifier,
            hail_mary,
            set_piece,
        },
    )
}

#[derive(Clone, Copy)]
struct Thrown<'a> {
    result: PassResult,
    ctx: &'a PassDeclaredContext,
}

fn does_keep_ball(m: &mut Match, passer: PlayerId, result: PassResult) -> Flow<bool> {
    let PassResult {
        roll,
        fumbled,
        accurate,
        ..
    } = result;
    let mut ctx = PassResultContext {
        player: passer,
        roll,
        fumbled,
        accurate,
        keep_ball: false,
        triggers: Vec::new(),
    };
    fold_pass_result(m, &[passer], &mut ctx)?;
    m.announce(ctx.triggers)?;
    Ok(ctx.keep_ball)
}

fn throw_ball(m: &mut Match, throw: Throw, thrown: Thrown) -> Flow<Outcome> {
    let Thrown { result, ctx } = thrown;
    let PassResult {
        accurate,
        pass_type,
        ..
    } = result;
    let does_keep = does_keep_ball(m, throw.passer, result)?;
    let mut flight = PassFlight {
        player: throw.passer,
        from: throw.from,
        to: throw.target,
        pass_type,
        accurate,
        progress: None,
    };
    if result.fumbled {
        flight.fly(m, throw.from, None)?;
        return if does_keep {
            safe_pass(m, throw)
        } else {
            fumble(m, throw)
        };
    }
    if !ctx.suppress_interception {
        let interference = Interference {
            flight: &mut flight,
            cloud_burster: ctx.cloud_burster,
        };
        if let Some(interceptor) = resolve_interception(m, interference)? {
            return intercepted(
                m,
                throw,
                Caught {
                    flight,
                    interceptor,
                },
            );
        }
    }
    if is_wall_square(&m.format, throw.target) {
        ricochet(m, throw, flight)?;
    } else {
        come_down(m, throw, flight)?;
    }
    Ok(Outcome::Thrown)
}

fn safe_pass(m: &mut Match, throw: Throw) -> Flow<Outcome> {
    m.emit(Event::Notification("Safe Pass! Ball held.".into()))?;
    if let Some(at) = m.player(throw.passer)?.at {
        m.place_ball(resting_ball(m, at), at)?;
    }
    m.finish_activation(throw.passer)?;
    Ok(Outcome::Over)
}

fn fumble(m: &mut Match, throw: Throw) -> Flow<Outcome> {
    m.emit(Event::Notification("FUMBLE!".into()))?;
    if let Some(at) = m.player(throw.passer)?.at {
        let ball = resting_ball(m, at);
        m.place_ball(ball, at)?;
        m.add_next(move |m| {
            bounce(
                m,
                Bounce {
                    ball: Some(ball),
                    ..Bounce::at(at)
                },
            )
        })?;
    }
    m.trigger_turnover("Fumbled Pass")?;
    Ok(Outcome::Thrown)
}

#[derive(Clone, Copy)]
struct Caught {
    flight: PassFlight,
    interceptor: PlayerId,
}

fn intercepted(m: &mut Match, throw: Throw, caught: Caught) -> Flow<Outcome> {
    let Caught {
        flight,
        interceptor,
    } = caught;
    let catcher = m.player(interceptor)?;
    let Some(position) = catcher.at else {
        return fault("the interceptor left the pitch");
    };
    let notice = format!("{} intercepts the pass!", catcher.name());
    flight.fly(m, position, None)?;
    m.place_ball(throw.ball, position)?;
    m.emit(Event::PassIntercepted(PassIntercepted {
        passer: throw.passer,
        interceptor,
        position,
    }))?;
    m.emit(Event::Notification(notice))?;
    m.trigger_turnover("Intercepted")?;
    Ok(Outcome::Over)
}

fn come_down(m: &mut Match, throw: Throw, flight: PassFlight) -> Flow {
    let accurate = flight.accurate;
    let scatter_path = if accurate {
        None
    } else {
        Some(scatter_pass(m, throw.target)?)
    };
    let last = scatter_path.as_ref().and_then(|path| path.last()).copied();
    let landing = settle_landing(m, last.unwrap_or(throw.target))?;
    let last_in_bounds = scatter_path
        .as_ref()
        .and_then(|path| path.iter().rev().nth(1))
        .copied();
    flight.fly(m, landing, scatter_path)?;
    land(
        m,
        throw,
        Landing {
            square: landing,
            last_in_bounds,
            accurate,
        },
    )
}

fn ricochet(m: &mut Match, throw: Throw, flight: PassFlight) -> Flow {
    let bounced = ricochet_path(
        m,
        RicochetPathArgs {
            from: throw.from,
            wall: throw.target,
            accurate: flight.accurate,
        },
    )?;
    let shown = core::iter::once(bounced.wall)
        .chain(bounced.path.iter().copied())
        .collect();
    flight.fly(m, bounced.last, Some(shown))?;
    if is_caught_on_the_way(m, throw, &bounced.path)? {
        return Ok(());
    }
    let scattered = ricochet_drop(m, &bounced)?;
    if !is_on_pitch(&m.format, scattered) {
        let toward = Some(scattered);
        return m.throw_in_ball(
            bounced.last,
            ThrowIn {
                ball: throw.ball,
                toward,
                is_kickoff: false,
            },
        );
    }
    let square = settle_off_obstacle(m, scattered)?;
    let dropped = Throw {
        set_piece: false,
        ..throw
    };
    land(
        m,
        dropped,
        Landing {
            square,
            last_in_bounds: None,
            accurate: false,
        },
    )
}

fn pass_by(m: &Match, throw: Throw) -> Flow<CatchPass> {
    Ok(CatchPass {
        passer: throw.passer,
        passer_team: m.player(throw.passer)?.team,
        accurate: false,
        action: PassAction::Pass,
        set_piece: throw.set_piece,
    })
}

fn is_caught_on_the_way(m: &mut Match, throw: Throw, path: &[Square]) -> Flow<bool> {
    let mut there = path.iter().filter_map(|&square| m.player_at(square));
    let Some(catcher) = there.find(|player| player.has_tackle_zone()) else {
        return Ok(false);
    };
    let (player, at) = (catcher.id, catcher.at);
    place_ball(m, throw.ball, at)?;
    let pass = Some(CatchPass {
        set_piece: false,
        ..pass_by(m, throw)?
    });
    let options = CatchOptions {
        origin: Some(CatchOrigin::Pass),
        ball: Some(throw.ball),
        ..CatchOptions::default()
    };
    m.run_to_rest(move |m| {
        catch(
            m,
            Catch {
                player,
                options,
                pass,
            },
        )
    })?;
    Ok(true)
}

fn diving_catcher_at(m: &Match, landing: Square) -> Option<PlayerId> {
    let can_dive = |player: &&Player| {
        player.at.is_some_and(|at| at.is_beside(landing))
            && player.has_tackle_zone()
            && player.has(Skill::DivingCatch)
    };
    m.everyone()
        .filter(can_dive)
        .min_by_key(|player| player.at.map(|at| (at.y, at.x)))
        .map(|player| player.id)
}

#[derive(Clone, Copy)]
struct Landing {
    square: Square,
    last_in_bounds: Option<Square>,
    accurate: bool,
}

fn land(m: &mut Match, throw: Throw, landing: Landing) -> Flow {
    let Landing {
        square,
        last_in_bounds,
        accurate,
    } = landing;
    m.emit(Event::Notification(
        if accurate {
            "Accurate Pass!"
        } else {
            "Inaccurate Pass!"
        }
        .into(),
    ))?;
    if is_on_pitch(&m.format, square) {
        return land_on_pitch(m, throw, landing);
    }
    m.emit(Event::Notification("Ball Out of Bounds!".into()))?;
    let Some(from) = last_in_bounds else {
        return fault("Pass left the pitch without a path");
    };
    m.throw_in_ball(
        from,
        ThrowIn {
            ball: throw.ball,
            toward: Some(square),
            is_kickoff: false,
        },
    )
}

fn land_on_pitch(m: &mut Match, throw: Throw, landing: Landing) -> Flow {
    let Landing {
        square, accurate, ..
    } = landing;
    let ball = Some(throw.ball);
    let caught_by = CatchPass {
        accurate,
        ..pass_by(m, throw)?
    };
    let options = CatchOptions {
        origin: Some(CatchOrigin::Pass),
        ball,
        ..CatchOptions::default()
    };
    if let Some(player) = m.player_at(square).map(|player| player.id) {
        place_ball(m, throw.ball, Some(square))?;
        let options = CatchOptions {
            is_pass_target: square == throw.target,
            ..options
        };
        let caught = Catch {
            pass: Some(caught_by),
            ..Catch::of(player, options)
        };
        return m.add_next(move |m| catch(m, caught));
    }
    m.place_ball(throw.ball, square)?;
    if let Some(player) = diving_catcher_at(m, square) {
        let options = CatchOptions {
            diving_catch: true,
            landing_position: Some(square),
            ..options
        };
        let pass = Some(CatchPass {
            set_piece: false,
            ..caught_by
        });
        let caught = Catch {
            pass,
            ..Catch::of(player, options)
        };
        return m.add_next(move |m| catch(m, caught));
    }
    m.emit(Event::Notification("Ball Lands in Empty Square".into()))?;
    m.add_next(move |m| {
        bounce(
            m,
            Bounce {
                ball,
                ..Bounce::at(square)
            },
        )
    })
}
