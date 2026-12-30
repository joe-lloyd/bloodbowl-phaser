use alloc::{format, sync::Arc, vec::Vec};

use crate::{
    events::{
        Announce, AnnouncementKind, DriveEffectGranted, DriveEndReason, DriveEnded, Event,
        PhaseChanged,
    },
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::pregame_tables::roll_you_dope_collapse,
    kickoff::{
        drive_effects::get_drive_effects,
        drive_hazards::heatwave_casualties,
        kickoff_dice::{RandomPlayers, on_pitch, random_players},
    },
    operations::secret_weapons_after_drive::secret_weapons_after_drive,
    reel::Beat,
    rules::{
        extra_time::roll_off,
        player_location::{PlayerDestination, move_player_to_box},
    },
    state::{
        moves::{DriveEnd, NextHalf},
        questions::{Answer, Question, ReactionQuestion},
        turn::DriveModifiers,
        words::{SubPhase, Weather},
    },
};

const CELEBRATION_MS: u32 = 2_000;
const CLEAR_PITCH_MS: u32 = 800;
const NEXT_DRIVE_MS: u32 = 400;

fn active_team_first(m: &Match) -> Vec<PlayerId> {
    let Some(team) = m.active_team else {
        return Vec::new();
    };
    m.squad(team)
        .chain(m.opponents_of(team))
        .map(|player| player.id)
        .collect()
}

fn you_dope_collapse(m: &mut Match) -> Flow {
    let everyone = m.everyone_ids();
    for player in roll_you_dope_collapse(m, &everyone)? {
        move_player_to_box(m, player, PlayerDestination::Ko)?;
        let line = format!(
            "You Dope!: {} collapses and is Knocked-out",
            m.player(player)?.name()
        );
        m.emit(Event::GameLog(line))?;
    }
    Ok(())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TouchdownCelebration {
    pub scoring_team: TeamId,
}

pub fn touchdown_celebration(m: &mut Match, op: TouchdownCelebration) -> Flow {
    m.beat(Beat::MomentsOr(CELEBRATION_MS));
    m.end_drive(
        DriveEnd::Touchdown,
        NextHalf {
            kicking_team: op.scoring_team,
        },
    )
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ClearPitch {
    pub reason: DriveEnd,
    pub next_kicking_team: Option<TeamId>,
    pub another_drive: bool,
}

fn faint(m: &mut Match, player: PlayerId) -> Flow {
    let confined = DriveModifiers {
        confined: Some(true),
        ..DriveModifiers::default()
    };
    get_drive_effects(m).modifiers.set(player, confined);
    let fainted = m.player(player)?;
    let granted = DriveEffectGranted {
        team: fainted.team,
        effect: "sweltering-heat".into(),
        detail: format!(
            "{} faints in the heat and misses the next drive",
            fainted.name()
        ),
    };
    m.emit(Event::DriveEffectGranted(granted))
}

pub fn clear_pitch(m: &mut Match, op: ClearPitch) -> Flow {
    m.wait_for_moments();
    let reason = match op.reason {
        DriveEnd::Touchdown => DriveEndReason::Touchdown,
        DriveEnd::Halftime => DriveEndReason::Halftime,
    };
    m.emit(Event::DriveEnded(DriveEnded {
        reason,
        next_kicking_team: op.next_kicking_team,
    }))?;
    let players = active_team_first(m);
    secret_weapons_after_drive(m, &players)?;
    let fainted = if op.another_drive {
        drive_end_faints(m)?
    } else {
        Vec::new()
    };
    if op.another_drive {
        you_dope_collapse(m)?;
    }
    m.wait(CLEAR_PITCH_MS);
    m.reset_drive_state()?;
    for player in fainted {
        faint(m, player)?;
    }
    Ok(())
}

fn drive_end_faints(m: &mut Match) -> Flow<Vec<PlayerId>> {
    if m.weather == Weather::SwelteringHeat {
        return sweltering_heat(m);
    }
    if m.weather != Weather::UndergroundHeatwave {
        return Ok(Vec::new());
    }
    let everyone = m.everyone_ids();
    heatwave_casualties(m, &everyone)
}

fn sweltering_heat(m: &mut Match) -> Flow<Vec<PlayerId>> {
    let count = m.roll_d3("Sweltering Heat", None)?;
    let mut fainted = Vec::new();
    for team in m.team_ids() {
        let reason = format!("Sweltering Heat — {}", m.team(team)?.name());
        let pool = on_pitch(m, team);
        fainted.extend(random_players(
            m,
            pool,
            RandomPlayers {
                reason: &reason,
                team,
                count,
            },
        )?);
    }
    Ok(fainted)
}

pub fn ko_recovery(m: &mut Match) -> Flow {
    let (phase, sub_phase) = (m.phase, Some(SubPhase::RecoverKo));
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase,
        sub_phase,
        active_team: None,
    }))?;
    m.roll_ko_recovery()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StartNextDrive {
    pub kicking_team: TeamId,
}

pub fn start_next_drive(m: &mut Match, op: StartNextDrive) -> Flow {
    m.wait(NEXT_DRIVE_MS);
    m.start_setup(Some(op.kicking_team))?;
    let headline = format!("{} kick next", m.team(op.kicking_team)?.name());
    m.emit(Event::Announce(Announce {
        kind: AnnouncementKind::NextKicker,
        headline,
        subtitle: Some("Set up for the next drive".into()),
    }))
}

pub fn extra_time_kickoff(m: &mut Match) -> Flow {
    let (home, away) = m.pair()?;
    let winner = roll_off(m, "Extra Time roll-off", (home, away))?;
    let other = if winner == home { away } else { home };
    let name = Arc::clone(&m.team(winner)?.card.name);
    let answer = m.ask(Question::Reaction(ReactionQuestion {
        player: PlayerId::NOBODY,
        chooser: winner,
        skill: "Extra Time".into(),
        prompt: format!("{name} won the roll-off. Kick off Extra Time? Choose No to receive."),
        opponent: None,
        after_push: None,
        square: None,
        scatter: None,
    }))?;
    let kicking_team = if answer == Answer::Accept(true) {
        winner
    } else {
        other
    };
    start_next_drive(m, StartNextDrive { kicking_team })
}
