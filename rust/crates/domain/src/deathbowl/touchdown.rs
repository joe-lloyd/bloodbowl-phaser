use alloc::{format, sync::Arc, vec::Vec};

use crate::{
    deathbowl::{
        opening_balls::{ball_name, centre_square},
        points::award_points,
    },
    events::{BallFlight, Event, PointsReason, Touchdown},
    game::{Flow, Match},
    ids::PlayerId,
    operations::bounce_operation::{Bounce, Catch, CatchOptions, ball_placed, bounce, catch},
    rules::balls::{is_stray, may_take_ball, other_ball_square, place_ball},
    service::scoreboard::{announce_score, log_drive},
    skills::contexts::CatchOrigin,
    square::Square,
    state::{turn::BallId, words::Status},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Scored {
    pub scorer: PlayerId,
    pub ball: BallId,
}

const fn other_ball(ball: BallId) -> BallId {
    if ball == 0 { 1 } else { 0 }
}

fn lifted_balls(m: &Match, scored: Scored) -> Flow<Vec<BallId>> {
    let Scored { scorer, ball } = scored;
    let team = m.player(scorer)?.team;
    let other = other_ball(ball);
    let holder = m.ball_square(other).and_then(|at| m.player_at(at));
    let holds = !is_stray(m, other)
        && holder.is_some_and(|holder| holder.team == team && holder.is(Status::Active));
    Ok(if holds {
        Vec::from([ball, other])
    } else {
        Vec::from([ball])
    })
}

fn count_touchdown(m: &mut Match, scorer: PlayerId) -> Flow {
    let team = m.player(scorer)?.team;
    m.score.add(team, 1);
    let score = m.score.count(team);
    award_points(m, scorer, PointsReason::Touchdown)?;
    m.emit(Event::Touchdown(Touchdown {
        team,
        score,
        scorer: Some(scorer),
    }))?;
    let name = Arc::clone(&m.team(team)?.card.name);
    let detail = format!(
        "{} scores for {name}, touchdown {score}. The ball re-enters in the centre.",
        m.player(scorer)?.name()
    );
    announce_score(m, team, detail)
}

fn note_scored_turn(m: &mut Match, scorer: PlayerId) -> Flow {
    let team = m.player(scorer)?.team;
    let scorers = m.turn.scoring_teams.get_or_insert_default();
    if !scorers.contains(&team) {
        scorers.push(team);
    }
    if m.active_team == Some(team) {
        m.turn.ends_after_activation = true;
    }
    if let Some(active) = m.active.as_mut().filter(|active| active.player == scorer) {
        active.stalling = None;
    }
    Ok(())
}

pub fn score_touchdown(m: &mut Match, scored: Scored) -> Flow {
    let lifted = lifted_balls(m, scored)?;
    for &ball in &lifted {
        place_ball(m, ball, None)?;
    }
    count_touchdown(m, scored.scorer)?;
    note_scored_turn(m, scored.scorer)?;
    for ball in lifted {
        m.add(move |m| ball_reentry(m, BallReentry { ball }))?;
    }
    Ok(())
}

fn landing(m: &mut Match, ball: BallId, square: Square) -> Flow {
    let occupant = m.player_at(square);
    let catcher =
        occupant.filter(|player| player.is(Status::Active) && may_take_ball(m, player, ball));
    if let Some(player) = catcher.map(|player| player.id) {
        m.place_ball(ball, square)?;
        let options = CatchOptions {
            origin: Some(CatchOrigin::Bounce),
            ball: Some(ball),
            ..CatchOptions::default()
        };
        return m.add_next(move |m| {
            catch(
                m,
                Catch::of(player, options),
            )
        });
    }
    if occupant.is_some() || other_ball_square(m, ball) == Some(square) {
        let on = Bounce {
            ball: Some(ball),
            bounces: Some(1),
            ..Bounce::at(square)
        };
        return m.add_next(move |m| bounce(m, on));
    }
    m.place_ball(ball, square)?;
    m.emit(ball_placed(square))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BallReentry {
    pub ball: BallId,
}

pub fn ball_reentry(m: &mut Match, op: BallReentry) -> Flow {
    let label = format!("Ball {} re-enters", ball_name(op.ball));
    let square = centre_square(m, &label, &[])?;
    log_drive(
        m,
        label,
        format!("It drops onto square {}, {}.", square.x, square.y),
    )?;
    let presentation = m.next_presentation("ball-flight");
    m.emit(Event::BallFlight(BallFlight {
        kind: "drop".into(),
        from: None,
        via: Vec::new(),
        to: square,
        presentation,
    }))?;
    landing(m, op.ball, square)
}
