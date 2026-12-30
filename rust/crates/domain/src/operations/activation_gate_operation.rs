use alloc::{format, string::String, vec::Vec};

use crate::{
    events::{
        ActionMustBeRedeclared, ActivationRollPassed, CasualtyCause, Event, PlayerKnockedDown,
        SkillOutcome, SkillTriggered,
    },
    game::{Flow, Halt, Match},
    ids::PlayerId,
    managers::player_action_manager::open_activation,
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{Bounce, bounce},
    },
    rolls::{Check, Checked},
    rules::balls::ground_ball,
    skill::Skill,
    skills::{
        contexts::{ActivationGate, GateFailure},
        folds::activation_declared,
        rerolls::{WithRerollOfferArgs, with_reroll_offer},
    },
    state::{
        player::Player,
        questions::{Answer, BitePurpose, BiteQuestion, Question, ReactionQuestion, RollKind},
        turn::Active,
        words::{Action, ConditionKind, Status},
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ActivationGates {
    pub player: PlayerId,
    pub action: Action,
}

fn rolling_as(m: &mut Match, player: PlayerId) -> Option<&mut Active> {
    m.active.as_mut().filter(|active| active.player == player)
}

fn mark_rolling(m: &mut Match, player: PlayerId, started: Option<bool>) {
    if let Some(active) = rolling_as(m, player) {
        active.activation_roll_started = started;
    }
}

fn gates_after_rage(gates: Vec<ActivationGate>) -> Vec<ActivationGate> {
    let rage = gates
        .iter()
        .position(|gate| gate.on_fail == GateFailure::SquigRage);
    gates
        .into_iter()
        .skip(rage.map_or(0, |rage| rage.saturating_add(1)))
        .collect()
}

fn gates_to_roll(m: &mut Match, op: ActivationGates) -> Flow<Vec<ActivationGate>> {
    let ActivationGates { player, action } = op;
    let Some(activating) = m.find(player).filter(|player| player.at.is_some()) else {
        return Ok(Vec::new());
    };
    let teammates: Vec<&Player> = m.teammates_of(player).collect();
    let declared = activation_declared(activating, action, &teammates);
    let (gates, triggers) = (declared.gates, declared.triggers);
    m.announce(triggers)?;
    let is_rage_settled =
        rolling_as(m, player).is_some_and(|active| active.squig_rage_settled == Some(true));
    Ok(if is_rage_settled {
        gates_after_rage(gates)
    } else {
        gates
    })
}

pub fn activation_gate(m: &mut Match, op: ActivationGates) -> Flow {
    let player = op.player;
    let gates = gates_to_roll(m, op)?;
    if gates.is_empty() {
        return Ok(());
    }
    mark_rolling(m, player, Some(true));
    let rolled = roll_gates(m, player, &gates);
    if rolled != Err(Halt::Unanswered) {
        mark_rolling(m, player, None);
    }
    rolled
}

fn roll_gate(m: &mut Match, player: PlayerId, gate: ActivationGate) -> Flow<Checked> {
    let roller = m.player(player)?;
    let (name, team) = (roller.card.name.clone(), roller.team);
    let reason = gate.skill.word();
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason,
            target: gate.target,
            modifier: gate.modifier,
            player: Some(&name),
            team: Some(team),
        })
    };
    let offer = WithRerollOfferArgs::of(player, RollKind::Activation, &mut roll);
    with_reroll_offer(
        m,
        WithRerollOfferArgs {
            roll_name: Some(reason),
            ..offer
        },
    )
}

fn roll_gates(m: &mut Match, player: PlayerId, gates: &[ActivationGate]) -> Flow {
    for &gate in gates {
        if gate.on_fail != GateFailure::SquigRage {
            m.commit_action(player)?;
        }
        if !roll_gate(m, player, gate)?.success {
            return apply_failure(m, player, gate);
        }
        let skill = gate.skill.word().into();
        m.emit(Event::ActivationRollPassed(ActivationRollPassed {
            player,
            skill,
        }))?;
        m.commit_action(player)?;
    }
    Ok(())
}

fn tell_failure(m: &mut Match, (player, skill): (PlayerId, Skill), effect: String) -> Flow {
    m.emit(Event::SkillTriggered(
        SkillTriggered::of(player, skill, effect).ending(SkillOutcome::Failed),
    ))
}

fn apply_failure(m: &mut Match, player: PlayerId, gate: ActivationGate) -> Flow {
    let skill = gate.skill;
    match gate.on_fail {
        GateFailure::Distracted => distract(m, player, skill),
        GateFailure::EndActivation => {
            let effect = format!("{skill}: the activation ends with nothing to show for it");
            tell_failure(m, (player, skill), effect)?;
            end_activation_now(m, player)
        }
        GateFailure::Rooted => take_root(m, player, skill),
        GateFailure::LashOut => lash_out_beside(m, player, skill),
        GateFailure::SquigRage => resolve_squig_rage(m, player),
        GateFailure::Bloodlust => thirst(m, player, skill),
    }
}

fn take_root(m: &mut Match, player: PlayerId, skill: Skill) -> Flow {
    let rooted = m.player_mut(player)?;
    rooted.add_condition(ConditionKind::Rooted, None);
    let effect = format!(
        "{skill}: {} becomes Rooted — they may act but not leave their square",
        rooted.name()
    );
    tell_failure(m, (player, skill), effect)?;
    m.emit_status(player)
}

fn lash_out_beside(m: &mut Match, player: PlayerId, skill: Skill) -> Flow {
    if let Some(victim) = standing_beside(m, player, Side::Teammates).first() {
        return lash_out(
            m,
            Lash {
                player,
                victim: *victim,
                skill,
            },
        );
    }
    let effect = format!("{skill}: no team-mate adjacent. The activation ends.");
    tell_failure(m, (player, skill), effect)?;
    end_activation_now(m, player)
}

fn thirst(m: &mut Match, player: PlayerId, skill: Skill) -> Flow {
    let effect =
        format!("{skill}: the thirst takes hold — the coach may change the action to a Move");
    tell_failure(m, (player, skill), effect)?;
    let hungry = m.player(player)?;
    let name = hungry.card.name.clone();
    let prompt =
        format!("{name} fails the Bloodlust roll — change the declared action to a Move Action?");
    if m.accepts(ReactionQuestion::of(hungry, skill, prompt))? {
        m.active = Some(Active::new(player, Some(Action::Move)));
        m.emit(Event::Notification(format!("{name} will Move instead")))?;
    }
    if let Some(active) = rolling_as(m, player) {
        active.bloodlust_unsated = Some(true);
    }
    Ok(())
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Side {
    Teammates,
    Opponents,
}

fn standing_beside(m: &Match, player: PlayerId, side: Side) -> Vec<PlayerId> {
    let Some((team, square)) = m
        .find(player)
        .and_then(|player| Some((player.team, player.at?)))
    else {
        return Vec::new();
    };
    let placed = |other: &Player| {
        let at = other
            .at
            .filter(|at| at.is_beside(square) && other.is(Status::Active))?;
        Some(((at.y, at.x), other.id))
    };
    let mut beside: Vec<_> = match side {
        Side::Teammates => m.teammates_of(player).filter_map(placed).collect(),
        Side::Opponents => m.opponents_of(team).filter_map(placed).collect(),
    };
    beside.sort_by_key(|(at, _)| *at);
    beside.into_iter().map(|(_, player)| player).collect()
}

fn can_rage_block(player: &Player) -> bool {
    player.is(Status::Active) || (player.is(Status::Prone) && player.has(Skill::JumpUp))
}

fn choose_rage_opponent(m: &mut Match, player: PlayerId) -> Flow<Option<PlayerId>> {
    if !can_rage_block(m.player(player)?) {
        return Ok(None);
    }
    let opponents = standing_beside(m, player, Side::Opponents);
    if opponents.len() < 2 {
        return Ok(opponents.first().copied());
    }
    choose_rage_target(m, (player, opponents), BitePurpose::SquigBlock)
}

fn choose_rage_target(
    m: &mut Match,
    (player, targets): (PlayerId, Vec<PlayerId>),
    purpose: BitePurpose,
) -> Flow<Option<PlayerId>> {
    if targets.is_empty() {
        return Ok(None);
    }
    let chooser = m.player(player)?.team;
    let question = BiteQuestion {
        player,
        chooser,
        targets: targets.clone(),
        purpose: Some(purpose),
    };
    let Answer::Bite(Some(chosen)) = m.ask(Question::Bite(question))? else {
        return Ok(None);
    };
    Ok(targets.into_iter().find(|target| *target == chosen))
}

fn resolve_squig_rage(m: &mut Match, player: PlayerId) -> Flow {
    let skill = Skill::SquigRage;
    if let Some(opponent) = choose_rage_opponent(m, player)? {
        let effect = format!(
            "{} must Block {}.",
            m.player(player)?.name(),
            m.player(opponent)?.name()
        );
        tell_failure(m, (player, skill), effect)?;
        return m.force_block(player, opponent);
    }
    let targets = standing_beside(m, player, Side::Teammates);
    let Some(victim) = choose_rage_target(m, (player, targets), BitePurpose::SquigKnockDown)?
    else {
        return distract(m, player, skill);
    };
    lash_out(
        m,
        Lash {
            player,
            victim,
            skill,
        },
    )?;
    reopen_activation(m, player)
}

fn reopen_activation(m: &mut Match, player: PlayerId) -> Flow {
    if m.turns.turnover {
        return Ok(());
    }
    let Some(opened) = rolling_as(m, player).map(|active| open_activation(active)) else {
        return Ok(());
    };
    m.active = Some(opened);
    m.emit(Event::ActionMustBeRedeclared(ActionMustBeRedeclared {
        player,
    }))
}

fn distract(m: &mut Match, player: PlayerId, skill: Skill) -> Flow {
    let dazed = m.player_mut(player)?;
    dazed.add_condition(ConditionKind::Distracted, None);
    let name = dazed.card.name.clone();
    tell_failure(
        m,
        (player, skill),
        format!("{skill}: {name} becomes Distracted. The activation ends."),
    )?;
    m.emit_status(player)?;
    m.emit(Event::Notification(format!("{name} is Distracted!")))?;
    end_activation_now(m, player)
}

#[derive(Clone, Copy)]
struct Lash {
    player: PlayerId,
    victim: PlayerId,
    skill: Skill,
}

fn lash_out(m: &mut Match, lash: Lash) -> Flow {
    let Lash {
        player,
        victim,
        skill,
    } = lash;
    let struck = m.player(victim)?;
    let Some(square) = struck.at else {
        return Ok(());
    };
    let effect = format!(
        "{skill}: {} lashes out at {}!",
        m.player(player)?.name(),
        struck.name()
    );
    tell_failure(m, (player, skill), effect)?;
    m.player_mut(victim)?.status = Status::Prone;
    m.emit(Event::PlayerKnockedDown(PlayerKnockedDown {
        player: victim,
        spill: None,
    }))?;
    m.emit_status(victim)?;
    let had_ball = ground_ball(m) == Some(square);
    if had_ball {
        m.add_next(move |m| bounce(m, Bounce::at(square)))?;
    }
    let blow = Armour {
        cause: CasualtyCause::LashOut,
        ..Armour::by(victim, player)
    };
    m.add_next(move |m| armour(m, blow))?;
    if had_ball {
        m.trigger_turnover("Lashed out at the ball carrier")
    } else {
        Ok(())
    }
}

fn end_activation_now(m: &mut Match, player: PlayerId) -> Flow {
    if rolling_as(m, player).is_some() {
        m.active = None;
    }
    m.finish_activation(player)
}
