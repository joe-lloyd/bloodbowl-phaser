use alloc::{format, vec::Vec};

use crate::{
    events::{CasualtyCause, Event, PlayerCasualtyInflicted, RefereeCause, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    operations::{
        casualty_operation::{Casualty, CasualtyOutcome, casualty},
        injury_verdict::roll_casualty,
        referee_call::resolve_send_off,
    },
    rules::{
        injury_rules::player_injury_table,
        player_location::{PlayerDestination, move_player_to_box},
    },
    skill::Skill,
    state::{
        player::Player,
        words::{Injury, Phase, Status},
    },
    variants::SecretWeapons,
};

const STAYS_ON: i32 = 4;
const LONER_STAYS_ON: i32 = 6;
const CROWD_CASUALTY_ON: i32 = 1;

fn is_gone(player: &Player, rule: SecretWeapons) -> bool {
    match player.status {
        Status::Reserve | Status::Removed => true,
        Status::Injured | Status::Dead => rule != SecretWeapons::Referee,
        Status::Active | Status::Prone | Status::Stunned | Status::Ko => false,
    }
}

fn secret_weapon_log(m: &mut Match, player: PlayerId, effect: &str) -> Flow {
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        player,
        Skill::SecretWeapon,
        effect,
    )))
}

fn roll_for_crowd(m: &mut Match, player: PlayerId) -> Flow<i32> {
    let weapon = m.player(player)?;
    let team = weapon.team;
    let reason = format!("Crowd v Secret Weapon ({})", weapon.name());
    m.roll_d6(&reason, Some(team))
}

fn crowd_casualty(m: &mut Match, victim: PlayerId) -> Flow {
    let cause = CasualtyCause::Crowd;
    m.emit(Event::PlayerCasualtyInflicted(PlayerCasualtyInflicted {
        causer: None,
        victim,
        cause,
        spp_eligible: false,
    }))
}

fn street_crowd(m: &mut Match, player: PlayerId) -> Flow {
    let needs = if m.player(player)?.has(Skill::Loner) {
        LONER_STAYS_ON
    } else {
        STAYS_ON
    };
    if roll_for_crowd(m, player)? >= needs {
        return secret_weapon_log(m, player, "Secret Weapon: fights free of the crowd");
    }
    secret_weapon_log(
        m,
        player,
        "Secret Weapon: the crowd drags them off, Badly Hurt",
    )?;
    move_player_to_box(m, player, PlayerDestination::Casualty)?;
    m.player_mut(player)?.injuries.push(Injury::BadlyHurt);
    crowd_casualty(m, player)
}

fn gutter_crowd(m: &mut Match, player: PlayerId) -> Flow {
    if roll_for_crowd(m, player)? >= STAYS_ON {
        return secret_weapon_log(m, player, "Secret Weapon: fights free of the crowd");
    }
    if roll_for_crowd(m, player)? > CROWD_CASUALTY_ON {
        secret_weapon_log(
            m,
            player,
            "Secret Weapon: the crowd runs them out of the game",
        )?;
        return move_player_to_box(m, player, PlayerDestination::SentOff);
    }
    secret_weapon_log(m, player, "Secret Weapon: the crowd leaves them a Casualty")?;
    let table = player_injury_table(m, m.player(player)?);
    let outcome = CasualtyOutcome::Rolled(roll_casualty(m, player, table)?);
    move_player_to_box(m, player, PlayerDestination::Casualty)?;
    crowd_casualty(m, player)?;
    m.run_to_rest(move |m| {
        casualty(
            m,
            Casualty {
                player,
                outcome,
                caused_by: None,
                cause: None,
            },
        )
    })
}

fn one_drive(m: &mut Match, player: PlayerId) -> Flow {
    secret_weapon_log(
        m,
        player,
        "Secret Weapon: sand in the works, out for the rest of the match",
    )?;
    move_player_to_box(m, player, PlayerDestination::SentOff)
}

fn referee(m: &mut Match, player: PlayerId) -> Flow {
    if m.phase == Phase::GameOver {
        return Ok(());
    }
    secret_weapon_log(m, player, "Secret Weapon: Sent-off at the end of the Drive")?;
    resolve_send_off(m, player, RefereeCause::SecretWeapon).map(|_| ())
}

pub fn secret_weapons_after_drive(m: &mut Match, players: &[PlayerId]) -> Flow {
    let rule = m.format.rules.secret_weapons;
    let after_drive = match rule {
        SecretWeapons::Referee => referee,
        SecretWeapons::OneDrive => one_drive,
        SecretWeapons::StreetCrowd => street_crowd,
        SecretWeapons::GutterCrowd => gutter_crowd,
    };
    let has_played = |player: &&Player| player.has(Skill::SecretWeapon) && !is_gone(player, rule);
    let drivers: Vec<PlayerId> = players
        .iter()
        .filter_map(|&id| m.find(id))
        .filter(has_played)
        .map(|player| player.id)
        .collect();
    for player in drivers {
        after_drive(m, player)?;
    }
    Ok(())
}
