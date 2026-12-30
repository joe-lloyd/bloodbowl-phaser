use alloc::format;

use crate::{
    events::{Event, SkillTriggered},
    game::{Flow, Match, Task},
    ids::PlayerId,
    operations::{
        bounce_operation::{Bounce, bounce},
        foul_operation::{Foul, foul},
        injury_operation::{Injury, injury},
    },
    rules::balls::ground_ball,
    skill::Skill,
    square::Square,
    state::{questions::ReactionQuestion, words::Status},
};

pub struct PileDriver {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub resume: Task,
}

fn pile_drive_square(m: &Match, op: &PileDriver) -> Flow<Option<Square>> {
    let (attacker, defender) = (m.player(op.attacker)?, m.player(op.defender)?);
    let is_down = defender.is(Status::Prone) || defender.is(Status::Stunned);
    let is_beside = attacker
        .at
        .zip(defender.at)
        .is_some_and(|(from, to)| from.is_beside(to));
    Ok(defender
        .at
        .filter(|_| attacker.is(Status::Active) && is_down && is_beside))
}

fn is_accepted(m: &mut Match, op: &PileDriver) -> Flow<bool> {
    let (attacker, defender) = (m.player(op.attacker)?, m.player(op.defender)?);
    let prompt = format!(
        "{} may make a free Foul on {}, then is Placed Prone — use Pile Driver?",
        attacker.name(),
        defender.name()
    );
    let question = ReactionQuestion {
        opponent: Some(op.defender),
        ..ReactionQuestion::of(attacker, Skill::PileDriver, prompt)
    };
    m.accepts(question)
}

fn drop_held_ball(m: &mut Match, attacker: PlayerId) -> Flow {
    let Some(at) = m
        .player(attacker)?
        .at
        .filter(|&at| ground_ball(m) == Some(at))
    else {
        return Ok(());
    };
    m.add_next(move |m| bounce(m, Bounce::at(at)))?;
    m.trigger_turnover("Pile Driver: the ball carrier was Placed Prone")
}

fn place_prone(m: &mut Match, attacker: PlayerId) -> Flow {
    if !m.player(attacker)?.is(Status::Active) {
        return Ok(());
    }
    m.player_mut(attacker)?.status = Status::Prone;
    m.emit_status(attacker)?;
    if m.player(attacker)?.has(Skill::BallAndChain) {
        let hurt = Injury {
            stunned_is_knocked_out: true,
            ..Injury::of(attacker)
        };
        m.run_to_rest(move |m| injury(m, hurt))?;
    }
    drop_held_ball(m, attacker)
}

pub fn pile_driver(m: &mut Match, op: PileDriver) -> Flow {
    let Some(target) = pile_drive_square(m, &op)? else {
        return (op.resume)(m);
    };
    if !is_accepted(m, &op)? {
        return (op.resume)(m);
    }
    let attacker = op.attacker;
    let effect = "Pile Driver: performs a free Foul, then is Placed Prone";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        attacker,
        Skill::PileDriver,
        effect,
    )))?;
    foul(
        m,
        Foul {
            fouler: attacker,
            target,
        },
    )?;
    place_prone(m, attacker)?;
    m.finish_activation(attacker)?;
    if m.active_as(attacker).is_some()
    {
        m.active = None;
    }
    Ok(())
}
