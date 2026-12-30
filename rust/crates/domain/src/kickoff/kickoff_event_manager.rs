use alloc::{format, string::String, vec::Vec};

use crate::{
    events::{
        Announce, AnnouncementKind, Event, KickoffEventStepResolved, KickoffEventStepStarted,
        KickoffTableReady, KickoffTableRolled, PlayerPlaced,
    },
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    kickoff::{
        kick_record::{close_with, kickoff_choice_of, kickoff_turn_of},
        kickoff_dice::{ResolverContext, TABLE_SHOWN_MS, step_to},
        kickoff_events::{
            KICKOFF_TABLE_ROLL, Sides, is_interactive_kickoff_event, is_pickable_kickoff_player,
            kickoff_event_owner,
        },
        kickoff_moment::{kickoff_outcome_line, kickoff_reveal_line},
        kickoff_resolvers::resolve_kickoff_event,
        kickoff_tables::{kickoff_event_for_roll, kickoff_event_meaning, roll_for_kickoff_event},
        kickoff_turn::{KickoffTurnStart, kickoff_turn_play, may_reselect},
    },
    managers::turn_manager::{close_kickoff_turn, finish_activation, start_kickoff_turn},
    rules::pitch_squares::is_standable_square,
    square::Square,
    state::{
        kick::{
            KickResolution, KickStep, KickoffChoice, KickoffEvent, KickoffOutcome, KickoffPlay,
        },
        player::Player,
        questions::{KickoffEventPending, Pending},
        words::KickStage,
    },
    table::Table,
    validators::setup_validator::is_in_setup_zone,
};

fn sides(m: &Match) -> Flow<Sides> {
    let (home, away) = m.pair()?;
    let is_home_kicking = m
        .kick
        .as_ref()
        .is_some_and(|kick| kick.kicking_team == home);
    Ok(if is_home_kicking {
        Sides {
            kicking: home,
            receiving: away,
        }
    } else {
        Sides {
            kicking: away,
            receiving: home,
        }
    })
}

struct TableResult {
    roll: i32,
    event: KickoffEvent,
}

fn announce_result(m: &mut Match, event: KickoffEvent, subtitle: impl Into<String>) -> Flow {
    m.emit(Event::Announce(Announce {
        kind: AnnouncementKind::KickoffResult,
        headline: event.word().into(),
        subtitle: Some(subtitle.into()),
    }))
}

fn reveal_table(m: &mut Match, sides: Sides) -> Flow<TableResult> {
    let presentation_id = m.next_presentation("kickoff-ready");
    m.emit(Event::KickoffTableReady(KickoffTableReady {
        presentation_id,
        kicking_team: sides.kicking,
    }))?;
    m.await_coach();
    let roll = m.roll_2d6(KICKOFF_TABLE_ROLL, Some(sides.kicking))?;
    let event = kickoff_event_for_roll(&m.format, roll)?;
    let presentation_id = m.next_presentation("kickoff-table");
    m.emit(Event::KickoffTableRolled(KickoffTableRolled {
        presentation_id,
        roll,
        event,
    }))?;
    m.await_presentation(TABLE_SHOWN_MS);
    let line = kickoff_reveal_line(m, event, sides)?;
    announce_result(m, event, line)?;
    m.wait_for_moments();
    Ok(TableResult { roll, event })
}

fn grant_interactive_effect(ctx: &mut ResolverContext) -> Flow {
    let event = ctx.outcome.event;
    if is_interactive_kickoff_event(event) {
        let owner = kickoff_event_owner(event, ctx.sides)?;
        ctx.grant(owner, format!("may resolve the {event} coach step"));
    }
    Ok(())
}

pub(crate) fn roll_and_resolve(m: &mut Match) -> Flow {
    let sides = sides(m)?;
    let rehearsed = m
        .kick
        .as_ref()
        .and_then(|kick| kick.rehearsal.as_ref())
        .map(|rehearsal| rehearsal.event);
    let TableResult { roll, event } = match rehearsed {
        Some(event) => TableResult {
            roll: roll_for_kickoff_event(&m.format, event),
            event,
        },
        None => reveal_table(m, sides)?,
    };
    let meaning = kickoff_event_meaning(&m.format, event).into();
    let mut ctx = ResolverContext {
        sides,
        outcome: KickoffOutcome {
            event,
            meaning,
            per_team: Table::default(),
        },
    };
    resolve_kickoff_event(m, &mut ctx)?;
    grant_interactive_effect(&mut ctx)?;
    let ResolverContext { outcome, .. } = ctx;
    let decided = kickoff_outcome_line(m, &outcome, sides);
    let resolution = KickResolution {
        roll,
        event,
        meaning: outcome.meaning.clone(),
        outcome,
    };
    if let Some(kick) = &mut m.kick {
        kick.resolution = Some(resolution.clone());
    }
    m.emit(Event::KickoffResult(resolution))?;
    match decided {
        Some(line) => announce_result(m, event, line),
        None => Ok(()),
    }
}

pub(crate) fn open_step(m: &mut Match, stage: KickStage) -> Flow {
    let choice = if stage == KickStage::Coach {
        event_choice(m)?
    } else {
        high_kick_choice(m)?
    };
    match choice {
        Some(choice) => choose_from(m, choice),
        None => Ok(()),
    }
}

fn resolved_event(m: &Match) -> Option<KickoffEvent> {
    m.kick
        .as_ref()?
        .resolution
        .as_ref()
        .map(|resolution| resolution.event)
}

fn event_choice(m: &mut Match) -> Flow<Option<KickoffChoice>> {
    let has_step = |event: &KickoffEvent| {
        is_interactive_kickoff_event(*event) && *event != KickoffEvent::HighKick
    };
    let Some(event) = resolved_event(m).filter(has_step) else {
        return Ok(None);
    };
    let team = kickoff_event_owner(event, sides(m)?)?;
    let selection_limit = step_size(m, event, team)?;
    let mut selected = Vec::new();
    if event == KickoffEvent::GetReadyLads {
        selected = eligible_player_ids(m, event, team);
        selected.truncate(usize::try_from(selection_limit).unwrap_or(0));
    }
    Ok(Some(KickoffChoice {
        event,
        team,
        selection_limit,
        selected,
        landing: None,
    }))
}

fn step_size(m: &mut Match, event: KickoffEvent, owner: TeamId) -> Flow<i32> {
    let rehearsed = m
        .kick
        .as_ref()
        .and_then(|kick| kick.rehearsal.as_ref()?.selection_limit);
    if let Some(limit) = rehearsed.filter(|limit| *limit != 0) {
        return Ok(limit);
    }
    if event == KickoffEvent::QuickAttack {
        return Ok(1);
    }
    if event == KickoffEvent::GetReadyLads {
        return Ok(i32::try_from(eligible_player_ids(m, event, owner).len()).unwrap_or(i32::MAX));
    }
    Ok(m.roll_d3(&format!("{event}: D3 + 1 players"), Some(owner))?
        .saturating_add(1))
}

fn no_high_kick(m: &mut Match, reason: &str) -> Flow<Option<KickoffChoice>> {
    m.emit(Event::GameLog(format!("High Kick: {reason}")))?;
    announce_result(m, KickoffEvent::HighKick, reason)?;
    m.wait_for_moments();
    Ok(None)
}

fn high_kick_choice(m: &mut Match) -> Flow<Option<KickoffChoice>> {
    if resolved_event(m) != Some(KickoffEvent::HighKick) {
        return Ok(None);
    }
    let Some(landing) = m.ball_square(0) else {
        return no_high_kick(
            m,
            "The kick is a touchback, so nobody is placed under the ball.",
        );
    };
    let team = sides(m)?.receiving;
    if !is_in_setup_zone(&m.format, landing, m.frame(team)?) {
        return no_high_kick(
            m,
            "The ball lands in No Man's Land, so nobody may be placed under it.",
        );
    }
    if let Some(holder) = m.player_at(landing) {
        let reason = format!(
            "{} already stands where the ball will land, so nobody else may be placed there.",
            holder.name()
        );
        return no_high_kick(m, &reason);
    }
    let event = KickoffEvent::HighKick;
    if eligible_player_ids(m, event, team).is_empty() {
        let reason = format!(
            "{} has no Open player to place under the ball.",
            m.team(team)?.name()
        );
        return no_high_kick(m, &reason);
    }
    Ok(Some(KickoffChoice {
        event,
        team,
        selection_limit: 1,
        selected: Vec::new(),
        landing: Some(landing),
    }))
}

fn choose_from(m: &mut Match, choice: KickoffChoice) -> Flow {
    let started = KickoffEventStepStarted {
        event: choice.event,
        team: choice.team,
        selection_limit: choice.selection_limit,
        landing_square: choice.landing,
    };
    if let Some(kick) = &mut m.kick {
        kick.step = Some(KickStep::Choose(choice));
    }
    m.emit(Event::KickoffEventStepStarted(started))
}

#[must_use]
pub fn kickoff_pending(m: &Match) -> Option<Pending> {
    kickoff_choice_of(m).map(|choice| {
        Pending::KickoffEvent(KickoffEventPending {
            chooser: choice.team,
            event: choice.event,
            selection_limit: choice.selection_limit,
            selected: choice.selected.clone(),
            moved: Vec::new(),
            awaiting_placement: Vec::new(),
            landing: choice.landing,
        })
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum StepEnd {
    Played,
    Skipped,
}

fn finish_step(m: &mut Match, end: StepEnd) -> Flow {
    let Some(KickoffChoice { event, team, .. }) = kickoff_choice_of(m) else {
        return Ok(());
    };
    let resolved = KickoffEventStepResolved {
        event: *event,
        team: *team,
        skipped: end == StepEnd::Skipped,
    };
    close_with(m, resolved)
}

fn selectable(m: &Match, player: &Player, event: KickoffEvent) -> bool {
    let opponents: Vec<&Player> = m.opponents_of(player.team).collect();
    is_pickable_kickoff_player(event, player, &opponents)
}

fn eligible_player_ids(m: &Match, event: KickoffEvent, team: TeamId) -> Vec<PlayerId> {
    m.squad(team)
        .filter(|player| selectable(m, player, event))
        .map(|player| player.id)
        .collect()
}

pub fn toggle_player_selection(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let picked = m.player(player)?;
    let may_pick =
        |choice: &KickoffChoice| picked.team == choice.team && selectable(m, picked, choice.event);
    if !kickoff_choice_of(m).is_some_and(may_pick) {
        return Ok(false);
    }
    let Some(KickStep::Choose(choice)) = m.kick.as_mut().and_then(|kick| kick.step.as_mut()) else {
        return Ok(false);
    };
    if choice.selected.contains(&player) {
        choice.selected.retain(|selected| *selected != player);
        return Ok(true);
    }
    let has_room =
        i32::try_from(choice.selected.len()).is_ok_and(|count| count < choice.selection_limit);
    if has_room {
        choice.selected.push(player);
    }
    Ok(has_room)
}

fn is_free_destination(m: &Match, player: PlayerId, to: Square) -> bool {
    is_standable_square(&m.format, to)
        && !m
            .everyone()
            .any(|other| other.id != player && other.at == Some(to))
}

fn may_step(m: &Match, player: &Player, to: Square) -> bool {
    kickoff_turn_of(m).is_some_and(|turn| matches!(turn.play, KickoffPlay::OneSquare(_)))
        && m.turn.team == Some(player.team)
        && !m.turn.activated.contains(&player.id)
        && player.at.is_some_and(|from| from.is_beside(to))
        && is_free_destination(m, player.id, to)
}

pub fn move_player(m: &mut Match, player: PlayerId, to: Square) -> Flow<bool> {
    if !may_step(m, m.player(player)?, to) {
        return Ok(false);
    }
    step_to(m, player, to)?;
    finish_activation(m, player)?;
    Ok(true)
}

pub fn place_player(m: &mut Match, player: PlayerId, at: Square) -> Flow<bool> {
    let is_chosen =
        |choice: &KickoffChoice| choice.landing == Some(at) && choice.selected.contains(&player);
    if !kickoff_choice_of(m).is_some_and(is_chosen) || !is_free_destination(m, player, at) {
        return Ok(false);
    }
    m.player_mut(player)?.at = Some(at);
    m.emit(Event::PlayerPlaced(PlayerPlaced {
        player,
        x: at.column(),
        y: at.row(),
    }))?;
    finish_step(m, StepEnd::Played)?;
    Ok(true)
}

pub fn confirm_step(m: &mut Match) -> Flow<bool> {
    let Some(KickoffChoice {
        event,
        team,
        selection_limit,
        selected,
        ..
    }) = kickoff_choice_of(m).cloned()
    else {
        return Ok(false);
    };
    if kickoff_turn_play(event).is_none() {
        finish_step(m, StepEnd::Played)?;
        return Ok(true);
    }
    if selected.is_empty() {
        return skip_step(m);
    }
    start_kickoff_turn(
        m,
        &KickoffTurnStart {
            event,
            team,
            players: selected,
            selection_limit,
        },
    )
}

pub fn skip_step(m: &mut Match) -> Flow<bool> {
    if kickoff_choice_of(m).is_none() {
        return Ok(false);
    }
    finish_step(m, StepEnd::Skipped)?;
    Ok(true)
}

pub fn reselect(m: &mut Match) -> Flow<bool> {
    let (Some(turn), Some(team)) = (kickoff_turn_of(m).cloned(), m.turn.team) else {
        return Ok(false);
    };
    if !may_reselect(m) {
        return Ok(false);
    }
    close_kickoff_turn(m)?;
    choose_from(
        m,
        KickoffChoice {
            event: turn.event,
            team,
            selection_limit: turn.selection_limit,
            selected: turn.players,
            landing: None,
        },
    )?;
    Ok(true)
}
