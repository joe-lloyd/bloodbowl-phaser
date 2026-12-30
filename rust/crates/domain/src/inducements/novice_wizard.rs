use alloc::{format, sync::Arc, vec::Vec};

use crate::{
    events::{CasualtyCause, Event, PlayerKnockedDown},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        inventory::{inducement_uses_left, spend_inducement},
        match_inducements::{PickRoll, ask_choice, choice_question, pick_random, turn_into_frog},
    },
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{Bounce, bounce},
    },
    rules::balls::ground_ball,
    square::Square,
    state::{
        inducements::Inducement,
        player::Player,
        questions::{ChoiceKind, InducementQuestion},
        words::Status,
    },
};

const FIREBOLT: &str = "Firebolt";
const TRANSMUTATION: &str = "Transmutation";
const SUCCESS: i32 = 3;
const FROG_DRIVES: i32 = 2;

#[must_use]
pub fn holds_novice_wizard(m: &Match, team: TeamId) -> bool {
    inducement_uses_left(m, team, Inducement::NoviceWizard) > 0
}

fn nearest_to(m: &mut Match, target: PlayerId) -> Flow<Option<PlayerId>> {
    let victim = m.player(target)?;
    let (Some(here), team) = (victim.at, victim.team) else {
        return Ok(None);
    };
    let distance = |player: &Player| player.at.map(|at| (at.distance(here), player.id));
    let others: Vec<(i32, PlayerId)> = m
        .everyone()
        .filter(|player| player.id != target)
        .filter_map(distance)
        .collect();
    let closest = others.iter().map(|(distance, _)| *distance).min();
    let near = others
        .iter()
        .filter(|(distance, _)| Some(*distance) == closest);
    let options: Vec<PlayerId> = near.map(|(_, player)| *player).collect();
    pick_random(
        m,
        &options,
        PickRoll {
            label: "Firebolt strays",
            team,
        },
    )
}

pub(crate) fn ball_under(m: &Match, player: PlayerId) -> Option<Square> {
    ground_ball(m).filter(|&ball| m.find(player).is_some_and(|player| player.at == Some(ball)))
}

pub(crate) fn drop_prone(m: &mut Match, victim: PlayerId) -> Flow {
    m.player_mut(victim)?.status = Status::Prone;
    m.emit(Event::PlayerKnockedDown(PlayerKnockedDown {
        player: victim,
        spill: None,
    }))?;
    m.emit_status(victim)
}

pub(crate) fn bounce_next(m: &mut Match, ball: Option<Square>) -> Flow {
    match ball {
        Some(ball) => m.add_next(move |m| bounce(m, Bounce::at(ball))),
        None => Ok(()),
    }
}

fn knock_down(m: &mut Match, victim: PlayerId) -> Flow {
    let dropped = ball_under(m, victim);
    if m.player(victim)?.is(Status::Active) {
        drop_prone(m, victim)?;
    }
    bounce_next(m, dropped)?;
    m.add_next(move |m| {
        armour(
            m,
            Armour {
                cause: CasualtyCause::Special,
                ..Armour::of(victim)
            },
        )
    })
}

fn firebolt(m: &mut Match, target: PlayerId, roll: i32) -> Flow {
    let victim = if roll >= SUCCESS {
        Some(target)
    } else {
        nearest_to(m, target)?
    };
    let name = victim
        .and_then(|victim| m.find(victim))
        .map_or("nobody", Player::name);
    let text = format!("Novice Wizard: Firebolt ({roll}) hits {name}");
    m.emit(Event::GameLog(text))?;
    victim.map_or(Ok(()), |victim| knock_down(m, victim))
}

fn transmute(m: &mut Match, target: PlayerId, roll: i32) -> Flow {
    if roll < SUCCESS {
        return m.emit(Event::GameLog(format!(
            "Novice Wizard: Transmutation ({roll}) fizzles"
        )));
    }
    let dropped = ball_under(m, target);
    turn_into_frog(m, target, FROG_DRIVES)?;
    let name = m.player(target)?.name();
    let text = format!("Novice Wizard: {name} is a Frog until the end of the next drive");
    m.emit(Event::GameLog(text))?;
    m.emit_status(target)?;
    bounce_next(m, dropped)
}

pub fn cast_novice_wizard(m: &mut Match, team: TeamId) -> Flow {
    if !holds_novice_wizard(m, team) {
        return Ok(());
    }
    let targets: Vec<PlayerId> = m
        .opponents_of(team)
        .filter(|player| player.at.is_some())
        .map(|player| player.id)
        .collect();
    if targets.is_empty() {
        return Ok(());
    }
    let question = InducementQuestion {
        skills: Some(Vec::from([FIREBOLT.into(), TRANSMUTATION.into()])),
        optional: true,
        ..choice_question(ChoiceKind::NoviceWizard, team, targets.clone())
    };
    let answer = ask_choice(m, question)?;
    let target = answer.player.filter(|player| targets.contains(player));
    let spell = answer
        .skill
        .filter(|spell| [FIREBOLT, TRANSMUTATION].contains(&&**spell));
    match (target, spell) {
        (Some(target), Some(spell)) => cast(
            m,
            Cast {
                team,
                target,
                spell,
            },
        ),
        (None, _) | (_, None) => Ok(()),
    }
}

struct Cast {
    team: TeamId,
    target: PlayerId,
    spell: Arc<str>,
}

fn cast(m: &mut Match, cast: Cast) -> Flow {
    let Cast {
        team,
        target,
        spell,
    } = cast;
    if !spend_inducement(m, team, Inducement::NoviceWizard)? {
        return Ok(());
    }
    let roll = m.roll_d6(&format!("Novice Wizard: {spell}"), Some(team))?;
    if *spell == *FIREBOLT {
        firebolt(m, target, roll)
    } else {
        transmute(m, target, roll)
    }
}
