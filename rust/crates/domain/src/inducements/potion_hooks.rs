use alloc::{format, vec::Vec};

use crate::{
    events::Event,
    game::{Flow, Match},
    ids::PlayerId,
    inducements::{
        potion_shared::kill_player, pregame_tables::confine_to_reserves,
        variant_state::has_potion_effect,
    },
    operations::bounce_operation::{Bounce, bounce},
    rules::{
        balls::{ball_of, resting_ball},
        player_location::{PlayerDestination, move_player_to_box},
    },
    square::Square,
    state::{inducements::PotionEffect, player::Player, words::Status},
    variants::Format,
};

fn is_able_to_act(player: &Player) -> bool {
    player.at.is_some() && matches!(player.status, Status::Active | Status::Prone)
}

#[must_use]
pub fn act_first_blocks(m: &Match, player: &Player) -> bool {
    let turned_over = m.turns.stunned_at_start.as_deref().unwrap_or_default();
    let has_acted = |player: &PlayerId| !turned_over.contains(player);
    if m.turn.activated.iter().any(has_acted)
        || m.active.is_some()
        || has_potion_effect(m, player.id, PotionEffect::ActFirst)
    {
        return false;
    }
    m.squad(player.team).any(|mate| {
        mate.id != player.id
            && is_able_to_act(mate)
            && !turned_over.contains(&mate.id)
            && has_potion_effect(m, mate.id, PotionEffect::ActFirst)
    })
}

fn is_in_wide_or_end_zone(format: &Format, square: Square) -> bool {
    let frames = format.layout.frames;
    let is_wide = frames
        .first()
        .is_some_and(|frame| frame.wide_zone_of(square).is_some());
    is_wide || frames.iter().any(|frame| frame.scores_at(square))
}

fn is_carrying(m: &Match, player: PlayerId) -> bool {
    m.find(player)
        .is_some_and(|player| ball_of(m, player).is_some())
}

fn drop_ball(m: &mut Match, square: Square) -> Flow {
    let ball = resting_ball(m, square);
    m.place_ball(ball, square)?;
    let fall = Bounce {
        ball: Some(ball),
        ..Bounce::at(square)
    };
    if m.is_working() {
        return m.add_next(move |m| bounce(m, fall));
    }
    m.when_idle(move |m| m.add_next(move |m| bounce(m, fall)));
    Ok(())
}

fn does_crave_cola(m: &Match, player: &Player) -> bool {
    player.is(Status::Active)
        && has_potion_effect(m, player.id, PotionEffect::OrcaCola)
        && player
            .at
            .is_some_and(|square| is_in_wide_or_end_zone(&m.format, square))
}

pub fn orca_cola_break(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let drinker = m.player(player)?;
    let Some(square) = drinker.at.filter(|_| does_crave_cola(m, drinker)) else {
        return Ok(false);
    };
    let is_carrying = is_carrying(m, player);
    move_player_to_box(m, player, PlayerDestination::Reserves)?;
    if is_carrying {
        drop_ball(m, square)?;
    }
    confine_to_reserves(m, player);
    let name = m.player(player)?.name();
    let text = format!("Orca-Cola: {name} heads to the concession stand for the rest of the drive");
    m.emit(Event::GameLog(text))?;
    Ok(true)
}

fn does_collapse(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let drinker = m.player(player)?;
    let (reason, team, square) = (
        format!("Fungus Beer ({})", drinker.name()),
        drinker.team,
        drinker.at,
    );
    if m.roll_d6(&reason, Some(team))? > 1 {
        return Ok(false);
    }
    let is_carrying = is_carrying(m, player);
    kill_player(m, player)?;
    if let Some(square) = square.filter(|_| is_carrying) {
        drop_ball(m, square)?;
    }
    let text = format!("Fungus Beer: {} drops dead", m.player(player)?.name());
    m.emit(Event::GameLog(text))?;
    Ok(true)
}

pub fn fungus_beer_collapse(m: &mut Match, players: &[PlayerId]) -> Flow<Vec<PlayerId>> {
    let is_drinker = |id: &PlayerId| {
        has_potion_effect(m, *id, PotionEffect::FungusBeer)
            && m.find(*id).is_some_and(|player| !player.is(Status::Dead))
    };
    let drinkers: Vec<PlayerId> = players.iter().copied().filter(is_drinker).collect();
    let mut fallen = Vec::new();
    for player in drinkers {
        if does_collapse(m, player)? {
            fallen.push(player);
        }
    }
    Ok(fallen)
}
