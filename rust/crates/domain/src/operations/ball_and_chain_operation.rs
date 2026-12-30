use alloc::{format, vec::Vec};

use crate::{
    events::{
        Event, PlayerMoved, PlayerMovedInAction, PlayerPushedIntoCrowd, ResumeBallAndChain,
        SkillTriggered,
    },
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::match_inducements::rush_modifier,
    kickoff::drive_effects::{effective_ma, with_drive_modifiers},
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{Bounce, bounce},
        crowd_injury_operation::{CrowdFall, CrowdInjury, crowd_injury},
        injury_operation::{Injury, injury},
        knock_down::knock_down_player,
        throw_in_template::{template_direction, to_cardinal_index},
    },
    rolls::Check,
    rules::{
        balls::ground_ball,
        pitch_squares::{PushLanding, landing_at},
        steady_footing::steady_footing_saves,
    },
    skill::Skill,
    skills::{
        movement::move_allowance,
        rerolls::{WithRerollOfferArgs, with_reroll_offer},
    },
    square::Square,
    state::{
        moves::ChainSquare,
        player::Player,
        questions::RollKind,
        words::{Action, Phase, Status},
    },
};

const SWING_MS: u32 = 400;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BallAndChain {
    pub fanatic: PlayerId,
    pub facing: Square,
}

fn may_swing(m: &mut Match, fanatic: PlayerId) -> Flow<bool> {
    let is_declared = m.active.as_ref().is_some_and(|active| {
        active.player == fanatic && active.action == Some(Action::BallAndChain)
    });
    let swinger = m.player(fanatic)?;
    if swinger.at.is_none() || m.turns.turnover || !is_declared {
        return Ok(false);
    }
    if !swinger.is(Status::Active) {
        m.emit(Event::Notification("The Fanatic must be Standing!".into()))?;
        return Ok(false);
    }
    Ok(swinger.has(Skill::BallAndChain) && movement_left(m, swinger) > 0)
}

fn movement_left(m: &Match, fanatic: &Player) -> i32 {
    let allowance = move_allowance(&with_drive_modifiers(m, fanatic));
    allowance.saturating_sub(m.turn.movement_used.count(fanatic.id))
}

fn announce_swing(m: &mut Match, fanatic: PlayerId) -> Flow {
    let text = format!("{} swings the ball and chain!", m.player(fanatic)?.name());
    m.emit(Event::Notification(text))?;
    let effect = "Ball & Chain Special Action";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        fanatic,
        Skill::BallAndChain,
        effect,
    )))
}

fn rush_fails(m: &mut Match, fanatic: PlayerId) -> Flow<bool> {
    let rusher = m.player(fanatic)?;
    if m.turn.movement_used.count(fanatic) <= effective_ma(m, rusher) {
        return Ok(false);
    }
    let (name, modifier) = (rusher.card.name.clone(), rush_modifier(m, rusher));
    let target = m.format.rules.rush_target;
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: "Rush",
            target,
            modifier,
            player: Some(&name),
            team: None,
        })
    };
    Ok(!with_reroll_offer(
        m,
        WithRerollOfferArgs::of(fanatic, RollKind::Rush, &mut roll),
    )?
    .success)
}

fn deviates_to(m: &mut Match, op: BallAndChain, from: Square) -> Flow<Square> {
    let team = m.player(op.fanatic)?.team;
    let facing = to_cardinal_index(op.facing.column(), op.facing.row());
    let roll = m.roll_d6("Ball & Chain Deviation", Some(team))?;
    let Some(direction) = template_direction(facing, roll) else {
        return fault(format!("No Ball & Chain direction for facing {facing}"));
    };
    Ok(from.plus(direction))
}

pub fn ball_and_chain(m: &mut Match, op: BallAndChain) -> Flow {
    let fanatic = op.fanatic;
    if !may_swing(m, fanatic)? {
        return Ok(());
    }
    if m.turn.movement_used.count(fanatic) == 0 {
        announce_swing(m, fanatic)?;
    }
    m.commit_action(fanatic)?;
    m.turn.movement_used.add(fanatic, 1);
    let square = ChainSquare {
        fanatic,
        rush_failed: rush_fails(m, fanatic)?,
        pushed_down: None,
    };
    m.let_caller_finish()?;
    m.wait(SWING_MS);
    let Some(from) = m.player(fanatic)?.at else {
        return Ok(());
    };
    let next = deviates_to(m, op, from)?;
    match landing_at(&m.format, next) {
        PushLanding::Wall | PushLanding::Pit => stop_at_obstacle(m, square),
        PushLanding::Crowd => lurch_off_the_pitch(m, square, (from, next)),
        PushLanding::Pitch => swing_into(m, square, next),
    }
}

fn stop_at_obstacle(m: &mut Match, square: ChainSquare) -> Flow {
    let text = format!(
        "{} lurches into an obstacle and stops!",
        m.player(square.fanatic)?.name()
    );
    m.emit(Event::Notification(text))?;
    m.add(move |m| finish_ball_and_chain_square(m, square))
}

fn lurch_off_the_pitch(
    m: &mut Match,
    square: ChainSquare,
    (exit_square, into): (Square, Square),
) -> Flow {
    let player = square.fanatic;
    let text = format!("{} lurches off the pitch!", m.player(player)?.name());
    m.emit(Event::Notification(text))?;
    m.player_mut(player)?.at = None;
    m.emit(Event::PlayerPushedIntoCrowd(PlayerPushedIntoCrowd {
        player,
        exit_square,
        into,
        pushed: None,
        awaits_follow_up: None,
    }))?;
    let fall = CrowdFall {
        is_turnover: true,
        ..CrowdFall::default()
    };
    m.add_next(move |m| {
        crowd_injury(
            m,
            CrowdInjury {
                player,
                exit_square,
                fall,
            },
        )
    })?;
    m.add(move |m| finish_ball_and_chain_square(m, square))
}

fn swing_into(m: &mut Match, square: ChainSquare, next: Square) -> Flow {
    let fanatic = square.fanatic;
    let Some(occupant) = m.player_at(next) else {
        move_ball_and_chain(m, fanatic, next)?;
        return m.add(move |m| finish_ball_and_chain_square(m, square));
    };
    let hit = occupant.id;
    if !occupant.is(Status::Active) {
        return m.ball_and_chain_collision(
            ChainSquare {
                pushed_down: Some(hit),
                ..square
            },
            hit,
        );
    }
    let text = format!(
        "{} smashes into {}!",
        m.player(fanatic)?.name(),
        occupant.name()
    );
    m.emit(Event::Notification(text))?;
    m.ball_and_chain_collision(square, hit)
}

fn is_swinging(m: &Match, fanatic: PlayerId) -> bool {
    m.find(fanatic)
        .is_some_and(|fanatic| fanatic.at.is_some() && fanatic.is(Status::Active))
}

pub fn finish_ball_and_chain_square(m: &mut Match, square: ChainSquare) -> Flow {
    let ChainSquare {
        fanatic,
        rush_failed,
        pushed_down,
    } = square;
    let pushed =
        pushed_down.filter(|&pushed| m.find(pushed).is_some_and(|pushed| pushed.at.is_some()));
    if let Some(pushed) = pushed {
        m.run_to_rest(move |m| armour(m, Armour::by(pushed, fanatic)))?;
    }
    if m.phase != Phase::Play {
        return Ok(());
    }
    if rush_failed && is_swinging(m, fanatic) && !steady_footing_saves(m, fanatic)? {
        fall_over(m, fanatic)?;
    }
    let left = movement_left(m, m.player(fanatic)?);
    if !is_swinging(m, fanatic) || left <= 0 || m.turns.turnover {
        return m.finish_activation(fanatic);
    }
    m.emit(Event::PlayerMovedInAction(PlayerMovedInAction {
        player: fanatic,
    }))?;
    m.emit(Event::ResumeBallAndChain(ResumeBallAndChain {
        player: fanatic,
    }))
}

fn fall_over(m: &mut Match, fanatic: PlayerId) -> Flow {
    let text = format!("{} falls over!", m.player(fanatic)?.name());
    m.emit(Event::Notification(text))?;
    knock_down_player(m, fanatic)?;
    let hurt = Injury {
        stunned_is_knocked_out: true,
        ..Injury::of(fanatic)
    };
    m.run_to_rest(move |m| injury(m, hurt))?;
    m.trigger_turnover("Ball & Chain fell over")
}

pub fn move_ball_and_chain(m: &mut Match, fanatic: PlayerId, to: Square) -> Flow {
    let Some(from) = m.player(fanatic)?.at else {
        return Ok(());
    };
    m.player_mut(fanatic)?.at = Some(to);
    m.emit(Event::PlayerMoved(PlayerMoved::along(
        fanatic,
        (from, to),
        Vec::from([to]),
    )))?;
    if ground_ball(m) == Some(to) {
        m.run_to_rest(move |m| bounce(m, Bounce::at(to)))?;
    }
    Ok(())
}
