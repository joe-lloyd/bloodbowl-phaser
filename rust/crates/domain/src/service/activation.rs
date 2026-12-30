use alloc::{boxed::Box, format, vec::Vec};

use crate::{
    events::{
        ActionResolved, DecisionResolved, Event, PlayerMovedInAction, RazzleDazzleSecondAction,
        ResumeBlitzMove, UiTurnover,
    },
    game::{Flow, Match, Task},
    ids::{PlayerId, TeamId},
    inducements::{
        match_inducements::{OfferMeasureArgs, holds_measure, offer_measure},
        potion_hooks::act_first_blocks,
    },
    kickoff::{
        drive_effects::{misses_this_turn, with_drive_modifiers},
        drive_hazards::rats_can_strike,
        kick_record::kickoff_turn_of,
        turn_hazards::{SwarmOfRats, swarm_of_rats},
    },
    managers::{
        block_activation::{end_block_activation, offer_pile_driver, resolve_hit_and_run},
        push_landing::release_held_knock_down,
        turn_manager,
    },
    operations::{
        ball_and_chain_operation::finish_ball_and_chain_square,
        bloodlust_bite_operation::{Bitten, BloodlustBite, Unsated, bloodlust_bite},
        crowd_takes_action_operation::{CrowdTakesAction, crowd_takes_action},
        in_order_operation::starts_at_once,
    },
    rules::{
        awaiting_declaration::{activation_rolling, awaiting_declaration},
        balls::{ball_of, ground_ball},
        secure_ball::is_securing_ball,
        stalling::{CanScoreWithoutDiceArgs, can_score_without_dice},
    },
    skill::Skill,
    skills::movement::move_allowance,
    state::{
        inducements::Measure,
        player::Player,
        words::{Action, Phase, Status},
    },
    validators::activation_validator,
};

fn has_ball(m: &Match, player: PlayerId) -> bool {
    m.find(player)
        .is_some_and(|player| ball_of(m, player).is_some())
}

#[must_use]
pub fn can_activate(m: &Match, player: PlayerId) -> bool {
    m.find(player).is_some_and(|player| {
        let squad: Vec<&Player> = m.squad(player.team).collect();
        activation_validator::can_activate(player, &m.turn)
            && !misses_this_turn(m, player, m.turn.number)
            && !act_first_blocks(m, player, &squad)
    })
}

#[must_use]
pub fn has_player_acted(m: &Match, player: PlayerId) -> bool {
    m.turn.activated.contains(&player)
}

fn bite_first(m: &mut Match, player: PlayerId, then: Bitten) -> Flow {
    m.add(move |m| {
        bloodlust_bite(
            m,
            BloodlustBite {
                player,
                unsated: Unsated::Consequences,
                then,
            },
        )
    })
}

pub fn end_turn(m: &mut Match) -> Flow {
    if m.turns.turnover {
        return Ok(());
    }
    if let Some(player) = m.active.as_ref().map(|active| active.player) {
        if take_unsated_bloodlust(m, player)? {
            return bite_first(m, player, Box::new(|m, _| m.end_turn()));
        }
        if take_stalling(m, player) {
            let then: Task = Box::new(Match::end_turn);
            return m.add(move |m| crowd_takes_action(m, CrowdTakesAction { player, then }));
        }
    }
    m.marks.crowd_rolled_for = None;
    if let Some(player) = m.active.as_ref().map(|active| active.player) {
        m.commit_action(player)?;
        m.active = None;
    }
    turn_manager::end_turn(m)
}

pub fn finish_activation(m: &mut Match, player: PlayerId) -> Flow {
    if let Some(square) = m
        .marks
        .ball_and_chain
        .take_if(|square| square.fanatic == player)
    {
        return m.add(move |m| finish_ball_and_chain_square(m, square));
    }
    if hold_for_second_action(m, player)? {
        if let Some(active) = &mut m.active {
            active.blitz_block_used = None;
        }
        return Ok(());
    }
    if take_unsated_bloodlust(m, player)? {
        return bite_first(m, player, Box::new(move |m, _| m.finish_activation(player)));
    }
    if take_stalling(m, player) {
        let then: Task = Box::new(move |m| m.finish_activation(player));
        return m.add(move |m| crowd_takes_action(m, CrowdTakesAction { player, then }));
    }
    finish_remaining_activation(m, player)
}

fn finish_remaining_activation(m: &mut Match, player: PlayerId) -> Flow {
    m.marks.crowd_rolled_for = None;
    check_secure_ball_end(m, player)?;
    if m.active_as(player).is_some() {
        m.commit_action(player)?;
        m.active = None;
    }
    turn_manager::finish_activation(m, player)?;
    m.emit(Event::ActionResolved(ActionResolved { player }))?;
    if m.find(player)
        .is_some_and(|player| rats_can_strike(m, player))
    {
        m.add(move |m| swarm_of_rats(m, SwarmOfRats { player }))?;
    }
    Ok(())
}

#[must_use]
pub fn activation_over(m: &Match, player: PlayerId) -> bool {
    m.active_as(player).is_none() && has_player_acted(m, player)
}

#[must_use]
pub fn cannot_act_now(m: &Match, player: PlayerId) -> bool {
    awaiting_declaration(m, player) || activation_rolling(m, player) || activation_over(m, player)
}

fn may_act_again(m: &Match, player: PlayerId) -> bool {
    let razzle = m
        .active_as(player)
        .and_then(|active| active.razzle.as_ref());
    razzle.is_some_and(|razzle| razzle.actions.len() == 1 && razzle.awaiting_second != Some(true))
        && m.phase == Phase::Play
        && !m.turns.turnover
        && standing_player(m, player).is_some()
        && (!is_securing_ball(m, player) || has_ball(m, player))
}

fn hold_for_second_action(m: &mut Match, player: PlayerId) -> Flow<bool> {
    if !may_act_again(m, player) {
        return Ok(false);
    }
    m.commit_action(player)?;
    if let Some(razzle) = m.active.as_mut().and_then(|active| active.razzle.as_mut()) {
        razzle.awaiting_second = Some(true);
    }
    let text = format!(
        "Razzle-Dazzle: {} may declare a second Action",
        m.player(player)?.name()
    );
    m.emit(Event::GameLog(text))?;
    m.emit(Event::RazzleDazzleSecondAction(RazzleDazzleSecondAction {
        player,
    }))?;
    Ok(true)
}

fn is_stalling(m: &Match, staller: &Player) -> bool {
    let Some(active) = m.active_as(staller.id) else {
        return !has_player_acted(m, staller.id) && could_score_without_dice(m, staller);
    };
    let gives_ball_away = matches!(active.action, Some(Action::Pass | Action::Handoff));
    active.stalling == Some(true) && (!gives_ball_away || has_ball(m, staller.id))
}

fn take_stalling(m: &mut Match, player: PlayerId) -> bool {
    let is_caught = m.marks.crowd_rolled_for != Some(player)
        && m.phase == Phase::Play
        && standing_player(m, player).is_some_and(|staller| is_stalling(m, staller));
    if is_caught {
        record_stalling(m, player);
    }
    is_caught
}

#[must_use]
pub fn could_score_without_dice(m: &Match, player: &Player) -> bool {
    let players: Vec<&Player> = m.everyone().collect();
    m.frame(player.team).is_ok_and(|frame| {
        can_score_without_dice(
            m,
            CanScoreWithoutDiceArgs {
                player,
                players: &players,
                frame,
            },
        )
    })
}

pub fn take_unsated_bloodlust(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let active = m.active.as_mut().filter(|active| active.player == player);
    Ok(active.is_some_and(|active| active.bloodlust_unsated.take() == Some(true)))
}

pub fn bite_before_ball_action(m: &mut Match, player: PlayerId, perform: Task) -> Flow {
    let then: Bitten = Box::new(move |m, is_sated| {
        if is_sated {
            return perform(m);
        }
        if let Some(active) = m.active.as_mut().filter(|active| active.player == player) {
            active.bloodlust_unsated = Some(true);
        }
        Ok(())
    });
    m.add(move |m| {
        bloodlust_bite(
            m,
            BloodlustBite {
                player,
                unsated: Unsated::Refuse,
                then,
            },
        )
    })
}

pub fn finish_block_activation(m: &mut Match, attacker: PlayerId) -> Flow {
    m.emit(Event::DecisionResolved(DecisionResolved {
        kind: "follow-up".into(),
        result: None,
    }))?;
    let complete: Task = Box::new(move |m| complete_block_activation(m, attacker));
    if release_held_knock_down(m, attacker, complete)? {
        Ok(())
    } else {
        complete_block_activation(m, attacker)
    }
}

fn may_blitz_on(m: &Match, attacker: PlayerId) -> bool {
    let is_blitz = m
        .active_as(attacker)
        .is_some_and(|active| active.action == Some(Action::Blitz));
    m.find(attacker)
        .filter(|player| is_blitz && player.is(Status::Active))
        .is_some_and(|player| {
            m.turn.movement_used.count(attacker) < move_allowance(&with_drive_modifiers(m, player))
        })
}

fn complete_block_activation(m: &mut Match, attacker: PlayerId) -> Flow {
    let resume: Task = Box::new(move |m| m.finish_block_activation(attacker));
    if offer_pile_driver(m, attacker, resume)? {
        return Ok(());
    }
    if may_blitz_on(m, attacker) {
        m.emit(Event::PlayerMovedInAction(PlayerMovedInAction {
            player: attacker,
        }))?;
        return m.emit(Event::ResumeBlitzMove(ResumeBlitzMove { player: attacker }));
    }
    end_block_activation(m, attacker)
}

pub fn finish_stab_activation(m: &mut Match, attacker: PlayerId) -> Flow {
    if m.find(attacker)
        .is_some_and(|player| player.has(Skill::HitAndRun))
    {
        resolve_hit_and_run(m, attacker)
    } else {
        m.finish_activation(attacker)
    }
}

pub fn trigger_turnover(m: &mut Match, reason: &str) -> Flow {
    if m.phase == Phase::Kickoff && kickoff_turn_of(m).is_none() {
        return Ok(());
    }
    let Some(banner) = turn_manager::check_turnover(m, reason)? else {
        return Ok(());
    };
    if m.is_working() && !starts_at_once(m) {
        m.when_idle(move |m| {
            bite_before_turnover(m)?;
            m.when_idle(move |m| tell_turnover(m, banner));
            Ok(())
        });
        return Ok(());
    }
    let rest_of_caller = m.work.rest_of_caller.take();
    m.work.rest_of_caller = Some(Box::new(move |m| {
        rest_of_caller.map_or(Ok(()), |rest_of_caller| rest_of_caller(m))?;
        bite_before_turnover(m)?;
        tell_turnover(m, banner)
    }));
    m.when_idle(Match::let_caller_finish);
    Ok(())
}

fn bite_before_turnover(m: &mut Match) -> Flow {
    if let Some(player) = m.active.as_ref().map(|active| active.player)
        && take_unsated_bloodlust(m, player)?
    {
        bite_first(m, player, Box::new(|_, _| Ok(())))?;
    }
    Ok(())
}

fn tell_turnover(m: &mut Match, banner: UiTurnover) -> Flow {
    m.emit(Event::UiTurnover(banner))?;
    m.when_idle(|m| {
        offer_sports_espionage(m)?;
        m.wait_for_moments();
        turn_manager::complete_turnover(m)
    });
    Ok(())
}

fn offer_sports_espionage(m: &mut Match) -> Flow {
    let measure = Measure::SportsEspionage;
    let sufferer = m
        .active_team
        .filter(|team| m.phase == Phase::Play && holds_measure(m, *team, measure));
    let Some(team) = sufferer else {
        return Ok(());
    };
    let first = m.squad(team).next().map(|player| player.id);
    let Some(player) = m.active.as_ref().map(|active| active.player).or(first) else {
        return Ok(());
    };
    let name = m.team(team)?.name();
    let prompt =
        format!("{name} suffered a Turnover — use Sports Espionage for two team re-rolls?");
    if offer_measure(
        m,
        OfferMeasureArgs {
            team,
            player,
            measure,
            prompt,
        },
    )? {
        grant_espionage_rerolls(m, team)?;
    }
    Ok(())
}

fn grant_espionage_rerolls(m: &mut Match, team: TeamId) -> Flow {
    m.team_rerolls_used.get_or_insert_default().add(team, -2);
    let text = format!(
        "Sports Espionage: {} gains two team re-rolls",
        m.team(team)?.name()
    );
    m.emit(Event::GameLog(text))
}

fn check_secure_ball_end(m: &mut Match, player: PlayerId) -> Flow {
    let is_on_ball =
        ground_ball(m).is_some() && m.find(player).and_then(|player| player.at) == ground_ball(m);
    if is_securing_ball(m, player) && !is_on_ball {
        m.trigger_turnover("Secure the Ball ended off the ball")?;
    }
    Ok(())
}

fn record_stalling(m: &mut Match, player: PlayerId) {
    m.marks.crowd_rolled_for = Some(player);
    let stalled = m.stalling.get_or_insert_default();
    if !stalled.contains(&player) {
        stalled.push(player);
    }
}

fn standing_player(m: &Match, player: PlayerId) -> Option<&Player> {
    m.find(player)
        .filter(|player| player.at.is_some() && player.is(Status::Active))
}
