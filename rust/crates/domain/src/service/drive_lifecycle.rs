use alloc::{boxed::Box, vec::Vec};

use crate::{
    events::{DriveEffectExpired, Event, KoRecoveryRolled, PhaseChanged, PlayerSelected},
    game::{Flow, Marks, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        inventory::ko_recovery_bonus,
        match_inducements::{holds_measure, restore_frogs},
        pregame_tables::offer_you_dope,
    },
    kickoff::drive_effects::{drive_effects_empty, empty_drive_effects, get_drive_effects},
    managers::{
        ball_manager::{automatic_touchback, forget_kick, has_ball},
        setup_manager::reset_for_new_drive,
    },
    operations::bloodlust_bite_operation::{BloodlustBite, Unsated, bloodlust_bite},
    reel::Beat,
    rules::{
        balls::{ball_of, place_ball},
        injury_tables::{Knockout, knockout_recovery_target},
        player_location::{PlayerDestination, move_player_to_box},
        turn_spend::fresh_spend,
    },
    service::{activation::take_unsated_bloodlust, match_flow::touchdown},
    state::{
        inducements::Measure,
        words::{ConditionKind, Phase, Status, SubPhase},
    },
};

const KO_RECOVERY_MS: u32 = 500;
const FIRST_BALL: u8 = 0;

pub fn start_kickoff(m: &mut Match) -> Flow {
    forget_kick(m)?;
    m.phase = Phase::Kickoff;
    m.sub_phase = Some(SubPhase::RollKickoff);
    m.emit(Event::KickoffStarted)?;
    let kickoff = PhaseChanged {
        phase: Phase::Kickoff,
        sub_phase: m.sub_phase,
        active_team: None,
    };
    m.emit(Event::PhaseChanged(kickoff))?;
    if m.team_ids()
        .any(|team| holds_measure(m, team, Measure::YouDope))
    {
        m.add(offer_you_dope)?;
    }
    let kicking_team = m.setup.as_ref().and_then(|setup| setup.kicking_team);
    match kicking_team.filter(|&team| m.squad(team).all(|player| player.at.is_none())) {
        Some(team) => m.add(move |m| automatic_touchback(m, team)),
        None => Ok(()),
    }
}

pub fn select_kicker(m: &mut Match, player: PlayerId) -> Flow {
    if m.phase != Phase::Kickoff {
        return Ok(());
    }
    let kicker = Box::new(m.player(player)?.clone());
    m.emit(Event::PlayerSelected(PlayerSelected {
        player: Some(kicker),
    }))
}

pub fn add_touchdown(m: &mut Match, scorer: PlayerId) -> Flow {
    if m.phase != Phase::Play {
        return Ok(());
    }
    if take_unsated_bloodlust(m, scorer)? {
        let bite = BloodlustBite {
            player: scorer,
            unsated: Unsated::Consequences,
            then: Box::new(move |m, is_sated| {
                if is_sated {
                    m.add_touchdown(scorer)
                } else {
                    m.finish_activation(scorer)
                }
            }),
        };
        return m.add(move |m| bloodlust_bite(m, bite));
    }
    let ball = ball_of(m, m.player(scorer)?).unwrap_or(FIRST_BALL);
    touchdown(m, scorer, ball)
}

fn expire_drive_effects(m: &mut Match) -> Flow {
    let effects = get_drive_effects(m);
    if drive_effects_empty(effects) {
        return Ok(());
    }
    let mut teams: Vec<TeamId> = effects.free_rerolls.iter().map(|(team, _)| team).collect();
    let owed = effects
        .owed_assists
        .iter()
        .map(|(team, _)| team)
        .filter(|team| !effects.free_rerolls.has(*team));
    teams.extend(owed);
    for team in teams {
        m.emit(Event::DriveEffectExpired(DriveEffectExpired {
            team,
            effect: "drive-effects".into(),
            detail: "kickoff effects expire as the drive ends".into(),
        }))?;
    }
    m.drive_effects = Some(empty_drive_effects());
    Ok(())
}

pub fn reset_drive_state(m: &mut Match) -> Flow {
    restore_frogs(m)?;
    reset_for_new_drive(m)?;
    for ball in (0..).take(m.balls.len()) {
        place_ball(m, ball, None)?;
    }
    m.active = None;
    expire_drive_effects(m)?;
    forget_kick(m)?;
    reset_turn_usage(m);
    reset_activation_marks(m);
    for player in &mut m.players {
        if let Some(conditions) = &mut player.conditions {
            conditions.retain(|condition| condition.kind == ConditionKind::Frog);
        }
    }
    m.emit(Event::RefreshBoard)
}

fn forget_serious_knockout(m: &mut Match, player: PlayerId) {
    if let Some(serious) = &mut m.serious_knockouts {
        serious.retain(|knocked_out| *knocked_out != player);
    }
}

fn recovery_target(m: &Match, player: PlayerId) -> i32 {
    let is_serious = m
        .serious_knockouts
        .as_ref()
        .is_some_and(|serious| serious.contains(&player));
    let knockout = if is_serious {
        Knockout::Serious
    } else {
        Knockout::Ordinary
    };
    knockout_recovery_target(m.format.rules.short_injuries, knockout)
}

fn knocked_out(m: &mut Match) -> Vec<PlayerId> {
    let too_ill = m
        .match_inducements
        .as_mut()
        .map_or_default(|held| core::mem::take(&mut held.no_recovery));
    let may_wake = m
        .everyone()
        .filter(|player| player.is(Status::Ko) && !too_ill.contains(&player.id));
    may_wake.map(|player| player.id).collect()
}

pub fn roll_ko_recovery(m: &mut Match) -> Flow {
    for player in knocked_out(m) {
        let roll = m.roll_d6("KO Recovery", None)?;
        let kegs = ko_recovery_bonus(m, m.player(player)?.team);
        let recovered = roll.saturating_add(kegs) >= recovery_target(m, player);
        m.emit(Event::KoRecoveryRolled(KoRecoveryRolled {
            player,
            roll,
            recovered,
        }))?;
        m.beat(Beat::Skippable(KO_RECOVERY_MS));
        if recovered {
            move_player_to_box(m, player, PlayerDestination::Reserves)?;
            forget_serious_knockout(m, player);
        }
    }
    Ok(())
}

fn has_scored(m: &Match, player: PlayerId) -> bool {
    let Some(runner) = m.find(player).filter(|runner| runner.is(Status::Active)) else {
        return false;
    };
    let frame = m.format.layout.frames.get(runner.team.place());
    m.phase == Phase::Play
        && has_ball(m, runner)
        && runner
            .at
            .is_some_and(|at| frame.is_some_and(|frame| frame.scores_at(at)))
}

pub fn check_for_touchdown(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let is_scoring = has_scored(m, player);
    if is_scoring {
        m.add_touchdown(player)?;
    }
    Ok(is_scoring)
}

pub fn reset_activation_marks(m: &mut Match) {
    m.marks = Marks::default();
}

fn reset_turn_usage(m: &mut Match) {
    let turn = &mut m.turn;
    turn.activated.clear();
    turn.movement_used.clear();
    turn.has_punted = false;
    turn.has_secured_ball = false;
    turn.spend = fresh_spend();
    turn.has_thrown_team_mate = false;
    turn.has_kicked_team_mate = false;
    turn.has_thrown_bomb = false;
    m.turn_usage = None;
}
