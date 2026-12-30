use alloc::{format, sync::Arc, vec, vec::Vec};

use crate::{
    controllers::dodge_controller::{calculate_dodge_modifiers, leaving_marker},
    events::{DodgeStep, Event, PlayerKnockedDown, PlayerMoved, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    operations::armour_operation::{Armour, armour},
    rolls::Check,
    rules::{pitch_squares::free_neighbours, square_set::SquareSet},
    skill::Skill,
    skills::rerolls::{WithRerollOfferArgs, with_reroll_offer},
    square::Square,
    state::{
        player::Player,
        questions::{ReactionQuestion, RollKind},
        words::{Stat, Status},
    },
};

const MOST_STEPS: usize = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DodgeAway {
    pub marker: PlayerId,
    pub markers: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OnTheBallStep {
    pub from: Square,
    pub to: Square,
    pub dodge: Option<DodgeAway>,
}

#[derive(Clone, Copy)]
pub struct OnTheBallMove<'a> {
    pub passer: &'a Player,
    pub reactor: &'a Player,
    pub target: Square,
}

fn on_the_ball_reactors(m: &Match, passer: PlayerId) -> Flow<Vec<PlayerId>> {
    let can_react = |rival: &&Player| rival.is(Status::Active) && rival.has(Skill::OnTheBall);
    let mut reactors: Vec<((i8, i8), PlayerId)> = m
        .opponents_of(m.player(passer)?.team)
        .filter(can_react)
        .filter_map(|rival| rival.at.map(|at| ((at.y, at.x), rival.id)))
        .collect();
    reactors.sort_by_key(|(at, _)| *at);
    Ok(reactors.into_iter().map(|(_, reactor)| reactor).collect())
}

fn on_the_ball_step(m: &Match, run: OnTheBallMove, from: Square) -> Option<Square> {
    let OnTheBallMove {
        passer,
        reactor,
        target,
    } = run;
    let occupied: SquareSet = [passer.team, reactor.team]
        .into_iter()
        .flat_map(|team| m.squad(team))
        .filter(|player| player.id != reactor.id)
        .filter_map(|player| player.at)
        .collect();
    free_neighbours(&m.format, from, |square| occupied.has(square))
        .into_iter()
        .min_by_key(|square| (square.distance(target), square.y, square.x))
}

#[must_use]
pub fn on_the_ball_steps(m: &Match, run: OnTheBallMove) -> Vec<OnTheBallStep> {
    let opposition: Vec<&Player> = m.opponents_of(run.reactor.team).collect();
    let mut steps = Vec::new();
    let mut at = run.reactor.at;
    while let Some(from) = at.filter(|_| steps.len() < MOST_STEPS) {
        at = on_the_ball_step(m, run, from);
        steps.extend(at.map(|to| OnTheBallStep {
            from,
            to,
            dodge: leaving_marker(from, to, &opposition).map(|marker| DodgeAway {
                marker: marker.id,
                markers: -calculate_dodge_modifiers(to, &opposition),
            }),
        }));
    }
    steps
}

fn does_dodge_fail(m: &mut Match, reactor: PlayerId, dodge: DodgeAway) -> Flow<bool> {
    let dodger = m.player(reactor)?;
    let (card, target) = (Arc::clone(&dodger.card), dodger.stats.get(Stat::Ag));
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: "Dodge",
            target,
            modifier: -dodge.markers,
            player: Some(&card.name),
            team: None,
        })
    };
    Ok(!with_reroll_offer(
        m,
        WithRerollOfferArgs::of(reactor, RollKind::Dodge, &mut roll),
    )?
    .success)
}

fn move_on_the_ball(m: &mut Match, reactor: PlayerId, step: OnTheBallStep) -> Flow<bool> {
    let OnTheBallStep { from, to, dodge } = step;
    let failed = match dodge {
        Some(dodge) => does_dodge_fail(m, reactor, dodge)?,
        None => false,
    };
    let mover = m.player_mut(reactor)?;
    mover.at = Some(to);
    if failed {
        mover.status = Status::Prone;
    }
    let path = if dodge.is_some() {
        vec![to]
    } else {
        vec![from, to]
    };
    m.emit(Event::PlayerMoved(PlayerMoved {
        dodge: dodge.map(|dodge| DodgeStep {
            marker: dodge.marker,
            failed,
        }),
        ..PlayerMoved::along(reactor, (from, to), path)
    }))?;
    if !failed {
        return Ok(true);
    }
    m.emit(Event::PlayerKnockedDown(PlayerKnockedDown {
        player: reactor,
        spill: Some(true),
    }))?;
    m.emit_status(reactor)?;
    m.add_next(move |m| armour(m, Armour::of(reactor)))?;
    Ok(false)
}

fn does_react(m: &mut Match, reactor: PlayerId, target: Square) -> Flow<bool> {
    let player = m.player(reactor)?;
    let name = player.name();
    let prompt = format!("{name} may move up to 3 squares before the pass — use On the Ball?");
    let question = ReactionQuestion {
        square: Some(target),
        ..ReactionQuestion::of(player, Skill::OnTheBall, prompt)
    };
    Ok(m.accepts(question)? && m.player(reactor)?.at.is_some())
}

pub fn resolve_on_the_ball(m: &mut Match, passer: PlayerId, target: Square) -> Flow {
    for reactor in on_the_ball_reactors(m, passer)? {
        if !does_react(m, reactor, target)? {
            continue;
        }
        let effect = "On the Ball: reacting move before the Passing Ability Test";
        m.emit(Event::SkillTriggered(SkillTriggered::of(
            reactor,
            Skill::OnTheBall,
            effect,
        )))?;
        let run = OnTheBallMove {
            passer: m.player(passer)?,
            reactor: m.player(reactor)?,
            target,
        };
        for step in on_the_ball_steps(m, run) {
            if !move_on_the_ball(m, reactor, step)? {
                return Ok(());
            }
        }
    }
    Ok(())
}
