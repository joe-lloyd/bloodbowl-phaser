use alloc::{boxed::Box, vec, vec::Vec};

use crate::{
    events::{Event, PlayerKnockedDown},
    game::{Flow, Match, Task},
    ids::{PlayerId, TeamId},
    inducements::match_inducements::rush_modifier,
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{bounce, drop_from},
        in_order_operation::in_order,
    },
    rolls::Check,
    rules::{
        balls::ball_at, roll_preview::rush_roll_modifier, steady_footing::steady_footing_saves,
    },
    skills::{
        contexts::RushDeclaredContext,
        folds::fold_rush_declared,
        rerolls::{WithRerollOfferArgs, with_reroll_offer},
    },
    state::{questions::RollKind, words::Status},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RushAttempt {
    pub attacker: PlayerId,
    pub rush: i32,
    pub team: Option<TeamId>,
}

fn announce_rush(m: &mut Match, attempt: RushAttempt) -> Flow {
    let RushAttempt { attacker, rush, .. } = attempt;
    let modifiers = rush_modifier(m, m.player(attacker)?);
    let mut ctx = RushDeclaredContext {
        player: attacker,
        rush,
        modifiers,
        triggers: Vec::new(),
    };
    fold_rush_declared(m, &[attacker], &mut ctx)?;
    m.announce(ctx.triggers)
}

pub fn rush_succeeds(m: &mut Match, attempt: RushAttempt) -> Flow<bool> {
    announce_rush(m, attempt)?;
    let RushAttempt { attacker, team, .. } = attempt;
    let name = m.player(attacker)?.card.name.clone();
    let mut roll = |m: &mut Match| {
        let modifier = rush_roll_modifier(m, m.player(attacker)?);
        let target = m.format.rules.rush_target;
        m.roll_skill_check(Check {
            reason: "Rush",
            target,
            modifier,
            player: Some(&name),
            team,
        })
    };
    let offer = WithRerollOfferArgs::of(attacker, RollKind::Rush, &mut roll);
    Ok(with_reroll_offer(m, offer)?.success || steady_footing_saves(m, attacker)?)
}

pub fn trip_on_the_rush(m: &mut Match, attacker: PlayerId) -> Flow {
    m.player_mut(attacker)?.status = Status::Prone;
    m.emit(Event::PlayerKnockedDown(PlayerKnockedDown {
        player: attacker,
        spill: Some(true),
    }))?;
    m.emit_status(attacker)?;
    let square = m.player(attacker)?.at;
    let mut after: Vec<Task> = vec![Box::new(move |m| armour(m, Armour::of(attacker)))];
    if let Some((square, ball)) = square.zip(ball_at(m, square)) {
        let drop = drop_from(&m.format, square, ball);
        after.push(Box::new(move |m| bounce(m, drop)));
    }
    if m.is_working() {
        return m.add_next(move |m| in_order(m, after));
    }
    m.when_idle(move |m| m.add_next(move |m| in_order(m, after)));
    Ok(())
}
