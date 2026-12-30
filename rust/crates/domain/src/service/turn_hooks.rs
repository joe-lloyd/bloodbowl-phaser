use alloc::{format, vec::Vec};

use crate::{
    deathbowl::scored_turn::turn_ending,
    events::{DriveEffectExpired, Event, PlayerStoodUp},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        match_inducements::holds_sports_wizard,
        novice_wizard::{cast_novice_wizard, holds_novice_wizard},
        sports_wizard::cast_sports_wizard,
    },
    kickoff::{
        drive_effects::get_drive_effects, drive_hazards::weather_acts_at_turn_end,
        kick_record::kickoff_turn_of, turn_hazards::weather_turn_end,
    },
    operations::in_order_operation::from_rest,
    service::sewer_pits::roll_sewer_pits,
    skills::{contexts::TurnEndingContext, folds::fold_turn_ending},
    state::{
        player::Player,
        words::{ConditionKind, Phase, Status},
    },
};

pub fn end_kickoff_turn_on_fall(m: &mut Match, player: PlayerId) -> Flow {
    let is_playing = kickoff_turn_of(m).is_some_and(|turn| turn.players.contains(&player));
    let Some(fallen) = m.find(player).filter(|_| is_playing) else {
        return Ok(());
    };
    let reason = format!("{} went down", fallen.name());
    m.trigger_turnover(&reason)
}

fn lose_condition(m: &mut Match, player: PlayerId, kind: ConditionKind) -> Flow {
    m.player_mut(player)?.remove_condition(kind);
    m.emit_status(player)
}

pub fn on_player_downed(m: &mut Match, player: PlayerId) -> Flow {
    if m.find(player)
        .is_some_and(|player| player.has_condition(ConditionKind::Rooted))
    {
        lose_condition(m, player, ConditionKind::Rooted)?;
    }
    Ok(())
}

fn is_chomp_marking(chomper: &Player, victim: &Player) -> bool {
    chomper.has_tackle_zone()
        && chomper
            .at
            .zip(victim.at)
            .is_some_and(|(there, here)| there.is_beside(here))
}

fn is_let_go(m: &Match, player: &Player) -> bool {
    player
        .condition(ConditionKind::Chomped)
        .is_some_and(|chomp| {
            let chomper = chomp.by.and_then(|chomper| m.find(chomper));
            !chomper.is_some_and(|chomper| is_chomp_marking(chomper, player))
        })
}

pub fn sweep_chomped(m: &mut Match) -> Flow {
    if !m
        .players
        .iter()
        .any(|player| player.has_condition(ConditionKind::Chomped))
    {
        return Ok(());
    }
    for player in m.everyone_ids() {
        if m.find(player).is_some_and(|player| is_let_go(m, player)) {
            lose_condition(m, player, ConditionKind::Chomped)?;
        }
    }
    Ok(())
}

fn cast_wizards(m: &mut Match, ending_team: TeamId) -> Flow<bool> {
    if m.phase != Phase::Play {
        return Ok(false);
    }
    let mut casters = Vec::from([ending_team]);
    casters.extend(m.rivals_of(ending_team));
    casters.retain(|team| holds_sports_wizard(m, *team));
    let has_novice = holds_novice_wizard(m, ending_team);
    if has_novice {
        m.add(move |m| cast_novice_wizard(m, ending_team))?;
    }
    for &team in &casters {
        m.add(move |m| cast_sports_wizard(m, team))?;
    }
    Ok(has_novice || !casters.is_empty())
}

pub fn turn_end_hazards(m: &mut Match, ending_team: TeamId) -> Flow<bool> {
    let has_weather = m.phase == Phase::Play && weather_acts_at_turn_end(m);
    let is_idle = !m.is_working();
    let mut has_hazards = has_weather;
    from_rest(m, |m| {
        if has_weather && is_idle {
            weather_turn_end(m)?;
            m.work.is_from_rest = false;
        } else if has_weather {
            m.add(weather_turn_end)?;
        }
        has_hazards |= roll_sewer_pits(m)?;
        has_hazards |= turn_ending(m, ending_team)?;
        has_hazards |= cast_wizards(m, ending_team)?;
        Ok(())
    })?;
    Ok(has_hazards)
}

fn expire_owed_assist(m: &mut Match, team: TeamId) -> Flow {
    let turn = m.turns.counts.count(team);
    let owed = &mut get_drive_effects(m).owed_assists;
    if owed.get(team).is_none_or(|owed| owed.turn != turn) {
        return Ok(());
    }
    owed.remove(team);
    m.emit(Event::DriveEffectExpired(DriveEffectExpired {
        team,
        effect: "offensive-assist".into(),
        detail: "the Cheering Fans assist went unused".into(),
    }))
}

pub fn handle_turn_ending(m: &mut Match, ending_team: TeamId) -> Flow {
    expire_owed_assist(m, ending_team)?;
    let players: Vec<PlayerId> = m
        .opponents_of(ending_team)
        .filter(|player| player.at.is_some())
        .map(|player| player.id)
        .collect();
    let mut ctx = TurnEndingContext {
        ending_team,
        rolled_for: Vec::new(),
        stand_up: Vec::new(),
        triggers: Vec::new(),
    };
    fold_turn_ending(m, &players, &mut ctx)?;
    for player in ctx.stand_up {
        let risen = m.player_mut(player)?;
        if risen.is(Status::Prone) {
            risen.status = Status::Active;
            m.emit(Event::PlayerStoodUp(PlayerStoodUp { player, cost: 0 }))?;
            m.emit_status(player)?;
        }
    }
    m.announce(ctx.triggers)
}
