use alloc::{boxed::Box, format, string::String};

use crate::{
    events::{
        CasualtyCause, CrowdAttacks, Event, InjuryResult, InjuryRolled, PlayerCasualtyInflicted,
    },
    game::{Flow, Match},
    ids::PlayerId,
    inducements::apothecary::{ApothecaryOffer, offer_apothecary},
    operations::{
        bounce_operation::{Bounce, bounce},
        casualty_operation::{Casualty, CasualtyOutcome, casualty},
        in_order_operation::{add_next_from_rest, starts_at_once},
        injury_operation::{ResolveInjuryRollArgs, reported_injury, resolve_injury_roll},
        injury_verdict::{Blame, InjuryVerdict, casualty_record_for, record_serious_knockout},
    },
    rules::{
        balls::{ball_on_square, resting_ball},
        injury_tables::Knockout,
        player_location::{PlayerDestination, move_player_to_box_quietly},
    },
    square::Square,
    state::{moves::ThrowIn, questions::Location, turn::BallId},
};

const INTO_CROWD_MS: u32 = 800;
const CROWD_ATTACK_MS: u32 = 6_000;
const AFTER_CROWD_MS: u32 = 600;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Trapdoor {
    pub carried_ball: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CrowdFall {
    pub is_turnover: bool,
    pub trapdoor: Option<Trapdoor>,
    pub carried_ball: Option<bool>,
    pub ball: Option<BallId>,
    pub pushed_by: Option<PlayerId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CrowdInjury {
    pub player: PlayerId,
    pub exit_square: Square,
    pub fall: CrowdFall,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Ball {
    Carried,
    Elsewhere,
}

impl CrowdInjury {
    fn carried_ball(&self, m: &Match) -> bool {
        let CrowdFall {
            trapdoor,
            carried_ball,
            ball,
            ..
        } = self.fall;
        ball.is_some()
            || carried_ball
                .or_else(|| trapdoor.map(|trapdoor| trapdoor.carried_ball))
                .unwrap_or_else(|| ball_on_square(m, self.exit_square))
    }
}

pub fn crowd_injury(m: &mut Match, op: CrowdInjury) -> Flow {
    let ball = open(m, &op)?;
    m.let_caller_finish()?;
    let roll = roll_injury(m, op.player)?;
    go_on(m, op, (ball, roll))
}

pub(crate) fn add_crowd_injury(m: &mut Match, op: CrowdInjury) -> Flow {
    if !starts_at_once(m) {
        return add_next_from_rest(m, Box::new(move |m| crowd_injury(m, op)));
    }
    let ball = open(m, &op)?;
    m.add_next(move |m| {
        let roll = roll_injury(m, op.player)?;
        go_on(m, op, (ball, roll))
    })
}

pub(crate) fn fall_while_walking(m: &mut Match, op: CrowdInjury, turnover: Option<&str>) -> Flow {
    let begun = if starts_at_once(m) {
        Some(open(m, &op)?)
    } else {
        None
    };
    if begun.is_some() {
        m.add_next(|_| Ok(()))?;
    }
    if let Some(reason) = turnover {
        m.trigger_turnover(reason)?;
    }
    let Some(ball) = begun else {
        return m.add_next(move |m| crowd_injury(m, op));
    };
    let roll = roll_injury(m, op.player)?;
    m.work.queue.pop_front();
    m.add_next(move |m| go_on(m, op, (ball, roll)))
}

fn injury_roll_type(m: &Match, player: PlayerId) -> Flow<String> {
    Ok(format!(
        "Injury by the Crowd ({})",
        m.player(player)?.name()
    ))
}

fn roll_injury(m: &mut Match, player: PlayerId) -> Flow<i32> {
    let roll_type = injury_roll_type(m, player)?;
    m.roll_2d6(&roll_type, None)
}

fn open(m: &mut Match, op: &CrowdInjury) -> Flow<Ball> {
    let ball = if op.carried_ball(m) {
        Ball::Carried
    } else {
        Ball::Elsewhere
    };
    let name = m.player(op.player)?.name();
    let text = if op.fall.trapdoor.is_some() {
        format!("{name} falls through a Trapdoor!")
    } else {
        format!("{name} is pushed into the crowd!")
    };
    m.emit(Event::Notification(text))?;
    if op.fall.trapdoor.is_some() {
        m.wait(INTO_CROWD_MS);
    } else {
        let presentation_id = m.next_presentation("crowd-attack");
        m.emit(Event::CrowdAttacks(CrowdAttacks {
            player: op.player,
            presentation_id,
        }))?;
        m.await_presentation(CROWD_ATTACK_MS);
    }
    Ok(ball)
}

fn go_on(m: &mut Match, op: CrowdInjury, (ball, roll): (Ball, i32)) -> Flow {
    let player = op.player;
    let roll_type = injury_roll_type(m, player)?;
    let verdict = resolve_injury_roll(
        m,
        ResolveInjuryRollArgs {
            player,
            roll,
            modifier: 0,
            caused_by: None,
        },
    )?;
    m.emit(Event::InjuryRolled(InjuryRolled {
        player,
        result: reported_injury(m, player, verdict.result),
        roll_type,
        dice_team: None,
        casualty_roll: verdict.casualty.map(|_| true),
        stunned_to_reserves: Some(true),
        causer: op.fall.pushed_by,
    }))?;
    m.wait_for_dice();
    settle(m, player, &verdict)?;
    m.emit_status(player)?;
    m.wait(AFTER_CROWD_MS);
    after_crowd(m, &op, ball)
}

fn settle(m: &mut Match, player: PlayerId, verdict: &InjuryVerdict) -> Flow {
    match verdict.result {
        InjuryResult::Stunned => {
            m.emit(Event::Notification("Thrown back to the reserves!".into()))?;
            move_player_to_box_quietly(m, player, PlayerDestination::Reserves)
        }
        InjuryResult::Ko => knocked_out(m, player, verdict.knockout),
        InjuryResult::BadlyHurt | InjuryResult::SeriouslyHurt | InjuryResult::Dead => {
            suffer(m, player, verdict)
        }
    }
}

fn knocked_out(m: &mut Match, player: PlayerId, knockout: Knockout) -> Flow {
    m.emit(Event::Notification("KNOCKED OUT!".into()))?;
    if offer_apothecary(
        m,
        player,
        ApothecaryOffer::Ko {
            location: Location::Crowd,
            position: None,
        },
    )? {
        return Ok(());
    }
    move_player_to_box_quietly(m, player, PlayerDestination::Ko)?;
    if knockout == Knockout::Serious {
        record_serious_knockout(
            m,
            player,
            Blame {
                caused_by: None,
                cause: CasualtyCause::Crowd,
            },
        )?;
    }
    Ok(())
}

fn suffer(m: &mut Match, player: PlayerId, verdict: &InjuryVerdict) -> Flow {
    m.emit(Event::Notification("CASUALTY!".into()))?;
    move_player_to_box_quietly(m, player, PlayerDestination::Casualty)?;
    m.emit(Event::PlayerCasualtyInflicted(PlayerCasualtyInflicted {
        causer: None,
        victim: player,
        cause: CasualtyCause::Crowd,
        spp_eligible: false,
    }))?;
    let outcome = CasualtyOutcome::Rolled(casualty_record_for(verdict.result, verdict.casualty));
    m.run_to_rest(move |m| {
        casualty(
            m,
            Casualty {
                player,
                outcome,
                caused_by: None,
                cause: None,
            },
        )
    })
}

fn after_crowd(m: &mut Match, op: &CrowdInjury, carried: Ball) -> Flow {
    let square = op.exit_square;
    let ball = op.fall.ball.unwrap_or_else(|| resting_ball(m, square));
    let is_trapdoor = op.fall.trapdoor.is_some();
    match carried {
        Ball::Carried if is_trapdoor => {
            m.place_ball(ball, square)?;
            m.add_next(move |m| {
                bounce(
                    m,
                    Bounce {
                        ball: Some(ball),
                        ..Bounce::at(square)
                    },
                )
            })?;
        }
        Ball::Carried => m.throw_in_ball(
            square,
            ThrowIn {
                ball,
                toward: None,
                is_kickoff: false,
            },
        )?,
        Ball::Elsewhere => {}
    }
    if !op.fall.is_turnover {
        return Ok(());
    }
    m.trigger_turnover(if is_trapdoor {
        "Fell through a Trapdoor"
    } else {
        "Pushed into the Crowd"
    })
}
