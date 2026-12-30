use alloc::format;

use crate::{
    events::{Event, PassAttempted, PuntDeclared, SkillTriggered},
    game::{Flow, Match, fault},
    ids::PlayerId,
    operations::{
        bounce_operation::{Bounce, Catch, CatchOptions, bounce, catch},
        throw_in_template::{template_direction, to_cardinal_index},
    },
    rules::{
        ball_flight::settle_off_obstacle,
        balls::{ball_on_square, ball_square, resting_ball},
        pitch_squares::is_on_pitch,
    },
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::{moves::ThrowIn, questions::ReactionQuestion, turn::BallId},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Punt {
    pub player: PlayerId,
    pub facing: Square,
}

#[derive(Clone, Copy)]
struct Kicked {
    roll: i32,
    distance: i32,
}

#[derive(Clone, Copy)]
struct PuntFlight {
    from: Square,
    direction: Square,
    distance: i32,
    landing: Square,
    into_crowd: bool,
}

fn does_kick_again(m: &mut Match, punter: PlayerId, what: &str) -> Flow<bool> {
    let prompt = format!("Use Kick to re-roll the Punt {what}?");
    let question = ReactionQuestion::of(m.player(punter)?, Skill::Kick, prompt);
    m.accepts(question)
}

fn roll_punt(m: &mut Match, punter: PlayerId) -> Flow<Kicked> {
    let holder = m.player(punter)?;
    let (team, has_kick) = (Some(holder.team), holder.has(Skill::Kick));
    let mut kicked = Kicked {
        roll: m.roll_d6("Punt Direction", team)?,
        distance: m.roll_d6("Punt Distance", team)?,
    };
    if has_kick {
        if does_kick_again(m, punter, "direction")? {
            kicked.roll = m.roll_d6("Punt Direction Re-roll", team)?;
        }
        if does_kick_again(m, punter, "distance")? {
            kicked.distance = m.roll_d6("Punt Distance Re-roll", team)?;
        }
    }
    Ok(kicked)
}

fn punt_flight(m: &mut Match, from: Square, course: (Square, i32)) -> Flow<PuntFlight> {
    let (direction, distance) = course;
    let mut landing = from;
    for _ in 0..distance {
        landing = landing.plus(direction);
        if !is_on_pitch(&m.format, landing) {
            return Ok(PuntFlight {
                from,
                direction,
                distance,
                landing,
                into_crowd: true,
            });
        }
    }
    let landing = settle_off_obstacle(m, landing)?;
    Ok(PuntFlight {
        from,
        direction,
        distance,
        landing,
        into_crowd: false,
    })
}

pub fn punt(m: &mut Match, op: Punt) -> Flow {
    let punter = m.player(op.player)?;
    let Some(from) = punter
        .at
        .filter(|&at| punter.has(Skill::Punt) && ball_on_square(m, at))
    else {
        return Ok(());
    };
    let Kicked { roll, distance } = roll_punt(m, op.player)?;
    let facing = to_cardinal_index(op.facing.column(), op.facing.row());
    let Some(direction) = template_direction(facing, roll) else {
        return fault(format!("No Punt direction for facing {facing}"));
    };
    let ball = resting_ball(m, from);
    let flight = punt_flight(m, from, (direction, distance))?;
    let presentation_id = m.next_presentation("punt");
    m.emit(Event::PuntDeclared(PuntDeclared {
        player: op.player,
        presentation_id,
        from,
        direction,
        distance,
        landing: flight.landing,
        into_crowd: flight.into_crowd,
    }))?;
    m.let_caller_finish()?;
    let land = if flight.into_crowd {
        punt_into_crowd
    } else {
        punt_down
    };
    land(m, op.player, (flight, ball))?;
    m.add(move |m| m.finish_activation(op.player))
}

fn punt_into_crowd(m: &mut Match, punter: PlayerId, (flight, ball): (PuntFlight, BallId)) -> Flow {
    let PuntFlight {
        direction,
        distance,
        landing,
        ..
    } = flight;
    let effect = format!("Punt: {distance} squares into the crowd");
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        punter,
        Skill::Punt,
        effect,
    )))?;
    m.trigger_turnover("Punt entered the crowd")?;
    m.throw_in_ball(
        landing.minus(direction),
        ThrowIn {
            ball,
            toward: Some(landing),
            is_kickoff: false,
        },
    )
}

fn punt_down(m: &mut Match, punter: PlayerId, (flight, ball): (PuntFlight, BallId)) -> Flow {
    let PuntFlight {
        from,
        distance,
        landing,
        ..
    } = flight;
    let effect = format!("Punt: {distance} squares via the Throw-in Template");
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        punter,
        Skill::Punt,
        effect,
    )))?;
    m.emit(Event::PassAttempted(PassAttempted {
        presentation_id: None,
        progress: None,
        player: punter,
        from,
        to: landing,
        pass_type: "Punt".into(),
        accurate: false,
        final_position: landing,
        scatter_path: None,
    }))?;
    m.place_ball(ball, landing)?;
    settle_punt(m, punter, (landing, ball))
}

fn settle_punt(m: &mut Match, punter: PlayerId, (landing, ball): (Square, BallId)) -> Flow {
    let is_through_crowd = does_settle_via_crowd(m, landing, ball)?;
    let team = m.player(punter)?.team;
    let holder = ball_square(m, ball).and_then(|at| m.player_at(at));
    if is_through_crowd {
        m.trigger_turnover("Punt entered the crowd")
    } else if holder.is_some_and(|holder| holder.team != team) {
        m.trigger_turnover("Opposition caught the Punt")
    } else {
        Ok(())
    }
}

fn does_settle_via_crowd(m: &mut Match, landing: Square, ball: BallId) -> Flow<bool> {
    let before = m.notes.throw_ins;
    match m.player_at(landing).map(|player| player.id) {
        Some(player) => {
            let options = CatchOptions {
                origin: Some(CatchOrigin::ThrowIn),
                ..CatchOptions::default()
            };
            m.run_to_rest(move |m| {
                catch(
                    m,
                    Catch::of(player, options),
                )
            })?;
        }
        None => m.run_to_rest(move |m| {
            bounce(
                m,
                Bounce {
                    ball: Some(ball),
                    ..Bounce::at(landing)
                },
            )
        })?,
    }
    Ok(m.notes.throw_ins != before)
}
