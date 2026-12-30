use alloc::vec::Vec;

use crate::{
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    operations::{
        bounce_operation::{Bounce, bounce},
        secret_weapons_after_drive::secret_weapons_after_drive,
    },
    rules::{
        balls::{ball_of, ball_on_square},
        player_location::{PlayerDestination, move_player_to_box},
    },
    skill::Skill,
    square::Square,
    state::{
        moves::Rotation,
        questions::{Answer, Question, ReserveMoveQuestion},
        turn::BallId,
        words::Status,
    },
};

struct HeldBall {
    ball: BallId,
    at: Square,
}

fn held_by_secret_weapons(m: &Match, players: &[PlayerId]) -> Vec<HeldBall> {
    let weapons = players
        .iter()
        .filter_map(|&player| m.find(player))
        .filter(|player| player.has(Skill::SecretWeapon));
    weapons
        .filter_map(|player| {
            Some(HeldBall {
                ball: ball_of(m, player)?,
                at: player.at?,
            })
        })
        .collect()
}

fn send_off_secret_weapons(m: &mut Match, scorers: &[TeamId]) -> Flow {
    let players: Vec<PlayerId> = scorers.iter().flat_map(|&team| m.squad_ids(team)).collect();
    let held = held_by_secret_weapons(m, &players);
    secret_weapons_after_drive(m, &players)?;
    for HeldBall { ball, at } in held {
        if m.player_at(at).is_none() {
            m.add(move |m| {
                bounce(
                    m,
                    Bounce {
                        ball: Some(ball),
                        ..Bounce::at(at)
                    },
                )
            })?;
        }
    }
    Ok(())
}

fn free_squares(m: &Match, team: TeamId, along: i8) -> Flow<Vec<Square>> {
    let frame = m.frame(team)?;
    let across = frame.arm.setup_across;
    let row = (across.min..=across.max).map(|lane| frame.square_at(along, lane));
    Ok(row
        .filter(|&square| m.player_at(square).is_none() && !ball_on_square(m, square))
        .collect())
}

fn landing_squares(m: &Match, team: TeamId) -> Flow<Vec<Square>> {
    let scrimmage = m.frame(team)?.arm.scrimmage;
    let line = free_squares(m, team, scrimmage)?;
    if line.is_empty() {
        free_squares(m, team, scrimmage.saturating_sub(1))
    } else {
        Ok(line)
    }
}

fn has_room(m: &Match, team: TeamId) -> bool {
    let on_pitch = m.squad(team).filter(|player| player.at.is_some()).count();
    i32::try_from(on_pitch).is_ok_and(|on_pitch| on_pitch < m.format.rules.setup.max_on_pitch)
}

fn reserve_offer(m: &Match, team: TeamId) -> Flow<Option<ReserveMoveQuestion>> {
    let reserves = m
        .squad(team)
        .filter(|player| player.is(Status::Reserve) && player.at.is_none());
    let players: Vec<PlayerId> = reserves.map(|player| player.id).collect();
    let squares = landing_squares(m, team)?;
    let is_open = has_room(m, team) && !players.is_empty() && !squares.is_empty();
    Ok(is_open.then_some(ReserveMoveQuestion {
        chooser: team,
        players,
        squares,
    }))
}

fn move_reserves(m: &mut Match, team: TeamId) -> Flow {
    while let Some(offer) = reserve_offer(m, team)? {
        let Answer::ReserveMove(Some((player, position))) = m.ask(Question::ReserveMove(offer))?
        else {
            return Ok(());
        };
        if m.player(player)?.team != team {
            return Ok(());
        }
        move_player_to_box(
            m,
            player,
            PlayerDestination::Pitch {
                position,
                status: Status::Active,
            },
        )?;
    }
    Ok(())
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScoredTurn {
    pub order: Vec<TeamId>,
    pub scorers: Vec<TeamId>,
}

pub fn scored_turn(m: &mut Match, op: ScoredTurn) -> Flow {
    let ScoredTurn { order, scorers } = op;
    let scorers: Vec<TeamId> = order
        .iter()
        .copied()
        .filter(|team| scorers.contains(team))
        .collect();
    send_off_secret_weapons(m, &scorers)?;
    m.roll_ko_recovery()?;
    for team in order {
        move_reserves(m, team)?;
    }
    Ok(())
}

#[must_use]
pub(crate) fn turn_order_from(m: &Match, team: TeamId) -> Vec<TeamId> {
    let rotation = if m.turn.is_half2 {
        Rotation::CounterClockwise
    } else {
        Rotation::Clockwise
    };
    let mut order = m.play_order_after(team, rotation);
    order.rotate_right(1);
    order
}

pub fn turn_ending(m: &mut Match, ending_team: TeamId) -> Flow<bool> {
    let Some(scorers) = m.turn.scoring_teams.clone() else {
        return Ok(false);
    };
    let op = ScoredTurn {
        order: turn_order_from(m, ending_team),
        scorers,
    };
    m.add(move |m| scored_turn(m, op))?;
    Ok(true)
}
