use alloc::format;

use crate::{
    events::{CasualtyCause, Event, PlayerKnockedDown},
    game::{Flow, Match, Task},
    ids::PlayerId,
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{Bounce, bounce},
        injury_operation::{Injury, injury},
    },
    rules::{balls::ground_ball, stalling::stalling_hits_on, steady_footing::steady_footing_saves},
    square::Square,
    state::words::Status,
    variants::StallingPenalty,
};

pub struct CrowdTakesAction {
    pub player: PlayerId,
    pub then: Task,
}

fn crowd_hits(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let hits_on = stalling_hits_on(m.format.rules.stalling_penalty, m.turn.number);
    let staller = m.player(player)?;
    let (name, team) = (staller.card.name.clone(), staller.team);
    m.emit(Event::Notification(format!(
        "{name} is Stalling! The crowd hits on a {hits_on}+"
    )))?;
    Ok(m.roll_d6(&format!("Crowd Takes Action ({name})"), Some(team))? >= hits_on)
}

fn is_missed(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let name = m.player(player)?.name();
    match m.format.rules.stalling_penalty {
        StallingPenalty::Bottle => {
            let notice = format!("A bottle hits {name}!");
            m.emit(Event::Notification(notice))?;
            Ok(false)
        }
        StallingPenalty::Crowd => {
            let notice = format!("The crowd pelts {name}!");
            m.emit(Event::Notification(notice))?;
            steady_footing_saves(m, player)
        }
    }
}

fn punish(m: &mut Match, player: PlayerId, square: Square) -> Flow {
    if is_missed(m, player)? {
        return Ok(());
    }
    let was_carrying = ground_ball(m) == Some(square);
    m.player_mut(player)?.status = Status::Prone;
    m.emit(Event::PlayerKnockedDown(PlayerKnockedDown {
        player,
        spill: None,
    }))?;
    m.emit_status(player)?;
    match m.format.rules.stalling_penalty {
        StallingPenalty::Bottle => {
            let hit = Injury {
                cause: Some(CasualtyCause::Special),
                ..Injury::of(player)
            };
            m.run_to_rest(move |m| injury(m, hit))?;
        }
        StallingPenalty::Crowd => {
            let hit = Armour {
                cause: CasualtyCause::Special,
                ..Armour::of(player)
            };
            m.run_to_rest(move |m| armour(m, hit))?;
        }
    }
    if was_carrying {
        m.run_to_rest(move |m| bounce(m, Bounce::at(square)))?;
    }
    m.trigger_turnover("The Crowd Takes Action")
}

pub fn crowd_takes_action(m: &mut Match, op: CrowdTakesAction) -> Flow {
    let CrowdTakesAction { player, then } = op;
    if let Some(square) = m.find(player).and_then(|player| player.at)
        && crowd_hits(m, player)?
    {
        punish(m, player, square)?;
    }
    then(m)
}
