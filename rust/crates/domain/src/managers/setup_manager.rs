use alloc::{format, string::String, vec::Vec};

use crate::{
    commands::FormationPosition,
    events::{
        Event, PhaseChanged, PlacementInvalid, PlayerPlaced, PlayersSwapped,
        SetupConcessionOffered, SetupConcessionResolved,
    },
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    kickoff::drive_effects::get_drive_effects,
    managers::{
        setup_status::{
            TeamSetup, empty_setup_status, squares_of, swarm_of, swarm_player_limits,
            team_setup_status, whole,
        },
        weather_manager::roll_weather,
    },
    rules::{
        player_location::{
            PlayerBox, PlayerDestination, move_player_to_box_quietly, player_box_of,
        },
        raise_dead::has_roster_rule,
        setup_availability::can_be_set_up,
        team_captain::team_captain,
    },
    setup::{
        deployment::{Assignment, assign_players},
        slot_fit::Slot,
    },
    square::Square,
    state::{
        player::Player,
        setup::{Setup, SetupTeam, SwarmTeam, Swarming},
        turn::MatchResult,
        words::{Concession, Ending, KeyWord, Phase, Status, SubPhase},
    },
    table::Table,
    validators::setup_validator::{ValidatePlacementArgs, validate_placement},
};

const WEATHER_SHOWN_MS: u32 = 2_000;
const NEXT_COACH_MS: u32 = 100;
const SWARMING: &str = "Swarming";

fn is_eligible(m: &Match, player: &Player) -> bool {
    can_be_set_up(m, player, m.find_team(player.team))
}

fn get_eligible_players(m: &Match, team: TeamId) -> Vec<&Player> {
    m.squad(team)
        .filter(|player| is_eligible(m, player))
        .collect()
}

#[must_use]
pub fn is_available(m: &Match, player: &Player) -> bool {
    let is_swarmer = swarm_of(m, player.team).is_none_or(|swarm| {
        !swarm.base_players.contains(&player.id) && player.has_keyword(KeyWord::Lineman)
    });
    is_swarmer && is_eligible(m, player)
}

fn return_to_dugout(m: &mut Match, player: PlayerId) -> Flow {
    m.player_mut(player)?.at = None;
    let returned = m.player(player)?;
    let destination = match player_box_of(returned) {
        PlayerBox::Pitch | PlayerBox::Reserves => PlayerDestination::Reserves,
        PlayerBox::Ko => PlayerDestination::Ko,
        PlayerBox::Casualty => PlayerDestination::Casualty,
        PlayerBox::SentOff => PlayerDestination::SentOff,
    };
    move_player_to_box_quietly(m, player, destination)
}

fn refuse(m: &mut Match, reason: impl Into<String>) -> Flow<bool> {
    let reason = reason.into();
    m.notes.last_setup_error = Some(reason.clone());
    m.emit(Event::Notification(reason))?;
    Ok(false)
}

fn create_setup_state(kicking_team: Option<TeamId>, receiving_team: Option<TeamId>) -> Setup {
    Setup {
        kicking_team,
        receiving_team,
        current_team: kicking_team,
        confirmed: Vec::new(),
        teams: Table::default(),
        swarming: None,
    }
}

fn pair_rival_of(m: &Match, team: TeamId) -> Flow<TeamId> {
    let (home, away) = m.pair()?;
    Ok(if team == home { away } else { home })
}

fn ensure_setup_state(m: &mut Match) -> Flow<&mut Setup> {
    if m.setup.is_none() {
        let kicking = match m.active_team {
            Some(active) => active,
            None => m.pair()?.0,
        };
        let receiving = pair_rival_of(m, kicking)?;
        m.setup = Some(create_setup_state(Some(kicking), Some(receiving)));
    }
    Ok(m.setup
        .get_or_insert_with(|| create_setup_state(None, None)))
}

fn is_confirmed(m: &Match, team: TeamId) -> bool {
    m.setup
        .as_ref()
        .is_some_and(|setup| setup.confirmed.contains(&team))
}

fn is_swarming(m: &Match) -> bool {
    m.setup
        .as_ref()
        .is_some_and(|setup| setup.swarming.is_some())
}

#[must_use]
pub fn get_formation_positions(m: &Match, team: TeamId) -> Vec<FormationPosition> {
    m.squad(team).filter_map(FormationPosition::of).collect()
}

fn fresh_status(m: &Match, team: TeamId) -> SetupTeam {
    let (Some(frame), Some(seated)) = (m.format.layout.frames.get(team.place()), m.find_team(team))
    else {
        return empty_setup_status(team);
    };
    team_setup_status(
        m,
        &TeamSetup {
            team,
            frame: *frame,
            positions: &get_formation_positions(m, team),
            eligible: &get_eligible_players(m, team),
            captain: team_captain(m, seated).filter(|captain| is_eligible(m, captain)),
        },
    )
}

#[must_use]
pub fn get_setup_status(m: &Match, team: TeamId) -> Option<SetupTeam> {
    m.setup.is_some().then(|| fresh_status(m, team))
}

fn update_status(m: &mut Match, team: TeamId) -> Flow<SetupTeam> {
    ensure_setup_state(m)?;
    get_drive_effects(m);
    let status = fresh_status(m, team);
    ensure_setup_state(m)?.teams.set(team, status.clone());
    Ok(status)
}

fn report_no_available_players(m: &mut Match, team: TeamId) -> Flow {
    if m.notes.reported_no_available_players.contains(&team) {
        return Ok(());
    }
    m.notes.reported_no_available_players.push(team);
    let name = m.team(team)?.name();
    let line = format!(
        "{name} has no available players — every player is knocked out, injured or sent off."
    );
    m.emit(Event::Notification(line.clone()))?;
    m.emit(Event::GameLog(line))
}

fn emit_status(m: &mut Match, team: TeamId) -> Flow {
    let status = update_status(m, team)?;
    let (available_player_count, concession) = (status.available, status.concession);
    m.emit(Event::SetupRestrictionsUpdated(status))?;
    if available_player_count == 0 {
        report_no_available_players(m, team)?;
    }
    if concession == Concession::Pending {
        m.emit(Event::SetupConcessionOffered(SetupConcessionOffered {
            team,
            available_player_count,
        }))?;
    }
    Ok(())
}

fn emit_setup_phase(m: &mut Match, active_team: Option<TeamId>) -> Flow {
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::Setup,
        sub_phase: m.sub_phase,
        active_team,
    }))
}

fn give_pitch_to(m: &mut Match, team: TeamId, sub_phase: SubPhase) -> Flow {
    ensure_setup_state(m)?.current_team = Some(team);
    m.sub_phase = Some(sub_phase);
    m.active_team = Some(team);
    update_status(m, team)?;
    Ok(())
}

fn hand_to(m: &mut Match, team: TeamId, sub_phase: SubPhase) -> Flow {
    give_pitch_to(m, team, sub_phase)?;
    emit_setup_phase(m, Some(team))?;
    emit_status(m, team)
}

pub fn start_setup(m: &mut Match, starting_team: Option<TeamId>) -> Flow {
    if m.phase == Phase::Setup && is_swarming(m) {
        return refuse(m, "Finish Swarming before starting another setup.").map(|_| ());
    }
    m.phase = Phase::Setup;
    m.notes.reported_no_available_players.clear();
    let Some(kicking) = starting_team else {
        return roll_before_coin_flip(m);
    };
    let receiving = pair_rival_of(m, kicking)?;
    m.setup = Some(create_setup_state(Some(kicking), Some(receiving)));
    for team in m.team_ids() {
        update_status(m, team)?;
    }
    hand_to(m, kicking, SubPhase::SetupKicking)
}

fn roll_before_coin_flip(m: &mut Match) -> Flow {
    m.sub_phase = Some(SubPhase::Weather);
    emit_setup_phase(m, None)?;
    roll_weather(m)?;
    m.when_idle(|m| {
        m.wait(WEATHER_SHOWN_MS);
        m.sub_phase = Some(SubPhase::CoinFlip);
        emit_setup_phase(m, None)
    });
    Ok(())
}

pub fn start_seat_setup(m: &mut Match, team: TeamId) -> Flow {
    m.phase = Phase::Setup;
    m.notes.reported_no_available_players.clear();
    m.setup
        .get_or_insert_with(|| create_setup_state(None, None));
    hand_to(m, team, SubPhase::SetupReceiving)
}

fn is_concession_pending(m: &Match, team: TeamId) -> bool {
    get_setup_status(m, team).is_some_and(|status| status.concession == Concession::Pending)
}

fn why_not_placed(m: &Match, player: &Player) -> Option<&'static str> {
    let is_closed = is_confirmed(m, player.team) && !is_swarming(m);
    let checks = [
        (
            m.active_team != Some(player.team),
            "Only the team currently setting up may place players.",
        ),
        (is_closed, "This team's formation is already confirmed."),
        (
            !is_eligible(m, player),
            "That player is not available for this drive.",
        ),
        (
            !is_available(m, player),
            "Swarming may only add reserve Linemen; the confirmed formation stays in place.",
        ),
        (
            is_concession_pending(m, player.team),
            "Choose whether to concede or play on before placing players.",
        ),
    ];
    checks
        .into_iter()
        .find(|(is_refused, _)| *is_refused)
        .map(|(_, reason)| reason)
}

fn why_square_refused(m: &Match, player: &Player, at: Square) -> Flow<Option<String>> {
    let eligible = get_eligible_players(m, player.team);
    let mut positions = get_formation_positions(m, player.team);
    positions.retain(|position| position.player != player.id);
    let validation = validate_placement(
        &m.format,
        ValidatePlacementArgs {
            candidate: at,
            current_positions: &squares_of(&positions),
            frame: m.frame(player.team)?,
            available_player_count: whole(eligible.len()),
            limits: swarm_player_limits(m, player.team, &eligible),
        },
    );
    if !validation.valid {
        let first = validation.errors.into_iter().next();
        return Ok(Some(
            first.unwrap_or_else(|| "Illegal setup placement.".into()),
        ));
    }
    let is_taken = m
        .everyone()
        .any(|other| other.id != player.id && other.at == Some(at));
    Ok(is_taken.then(|| "Only one player may occupy a pitch square.".into()))
}

pub fn place_player(m: &mut Match, player: PlayerId, at: Square) -> Flow<bool> {
    m.notes.last_setup_error = None;
    if m.phase != Phase::Setup {
        return refuse(m, "Players may only be placed during setup.");
    }
    if let Some(reason) = why_not_placed(m, m.player(player)?) {
        return refuse(m, reason);
    }
    let (x, y) = (at.column(), at.row());
    if let Some(reason) = why_square_refused(m, m.player(player)?, at)? {
        m.notes.last_setup_error = Some(reason.clone());
        m.emit(Event::PlacementInvalid(PlacementInvalid {
            player,
            x,
            y,
            reason: reason.clone(),
        }))?;
        return refuse(m, reason);
    }
    put_on_pitch(m, player, at)?;
    let team = m.player(player)?.team;
    update_status(m, team)?;
    m.emit(Event::PlayerPlaced(PlayerPlaced { player, x, y }))?;
    emit_status(m, team)?;
    Ok(true)
}

fn put_on_pitch(m: &mut Match, player: PlayerId, position: Square) -> Flow {
    move_player_to_box_quietly(
        m,
        player,
        PlayerDestination::Pitch {
            position,
            status: Status::Active,
        },
    )
}

fn is_setting_up(m: &Match, team: TeamId) -> bool {
    m.phase == Phase::Setup && m.active_team == Some(team)
}

pub fn remove_player(m: &mut Match, player: PlayerId) -> Flow {
    m.notes.last_setup_error = None;
    let removed = m.player(player)?;
    let (team, is_placed) = (removed.team, removed.at.is_some());
    if !is_setting_up(m, team) {
        return refuse(m, "Only the team currently setting up may remove players.").map(|_| ());
    }
    if swarm_of(m, team).is_some_and(|swarm| swarm.base_players.contains(&player)) {
        return refuse(
            m,
            "Swarming cannot remove a player from the confirmed formation.",
        )
        .map(|_| ());
    }
    if !is_placed {
        return Ok(());
    }
    return_to_dugout(m, player)?;
    update_status(m, team)?;
    m.emit(Event::PlayerRemoved(player))?;
    emit_status(m, team)
}

fn why_not_swapped(m: &Match, player1: &Player, player2: &Player) -> Option<&'static str> {
    if player1.team != player2.team || m.active_team != Some(player1.team) {
        return Some("Only players on the team currently setting up may be swapped.");
    }
    if player1.at.is_none() && player2.at.is_none() {
        return Some("Neither player is on the pitch.");
    }
    is_swarming(m).then_some("Swarming only adds reserve Linemen; players cannot be swapped.")
}

pub fn swap_players(m: &mut Match, player1: PlayerId, player2: PlayerId) -> Flow<bool> {
    m.notes.last_setup_error = None;
    if m.phase != Phase::Setup {
        return refuse(m, "Players may only be swapped during setup.");
    }
    if let Some(reason) = why_not_swapped(m, m.player(player1)?, m.player(player2)?) {
        return refuse(m, reason);
    }
    let exchanged = [
        (player1, m.player(player2)?.at),
        (player2, m.player(player1)?.at),
    ];
    for (player, position) in exchanged {
        match position {
            Some(position) => put_on_pitch(m, player, position)?,
            None => return_to_dugout(m, player)?,
        }
    }
    let team = m.player(player1)?.team;
    update_status(m, team)?;
    m.emit(Event::PlayersSwapped(PlayersSwapped { player1, player2 }))?;
    emit_status(m, team)?;
    Ok(true)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SkippedSlot {
    pub player: Option<PlayerId>,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SetupFormationResult {
    pub placed: Vec<PlayerId>,
    pub skipped: Vec<SkippedSlot>,
    pub status: SetupTeam,
}

fn why_no_formation(m: &Match, team: TeamId) -> Option<&'static str> {
    if is_swarming(m) {
        return Some(
            "Swarming adds reserve Linemen to the confirmed formation; presets cannot replace it.",
        );
    }
    if m.active_team != Some(team) || is_confirmed(m, team) {
        return Some("Only the team currently setting up may load a formation.");
    }
    is_concession_pending(m, team)
        .then_some("Choose whether to concede or play on before loading a formation.")
}

fn clear_team_placements(m: &mut Match, team: TeamId) -> Flow {
    for player in m.squad_ids(team) {
        if m.player(player)?.at.is_some() {
            return_to_dugout(m, player)?;
            m.emit(Event::PlayerRemoved(player))?;
        }
    }
    Ok(())
}

fn required_captain(m: &Match, team: TeamId) -> Option<PlayerId> {
    let captain = team_captain(m, m.find_team(team)?)?;
    is_eligible(m, captain).then_some(captain.id)
}

fn formation_slots(
    m: &Match,
    team: TeamId,
    formation: &[FormationPosition],
) -> Flow<Vec<FormationPosition>> {
    let max = usize::try_from(m.format.rules.setup.max_on_pitch).unwrap_or(0);
    let eligible = get_eligible_players(m, team);
    if formation.iter().any(|position| position.role.is_none()) {
        return Ok(formation
            .iter()
            .take(max.min(eligible.len()))
            .cloned()
            .collect());
    }
    let slot = |position: &FormationPosition| Slot {
        square: Square::of(position.x, position.y),
        role: position.role,
    };
    let squares: Vec<Slot> = formation.iter().take(max).map(slot).collect();
    Ok(assign_players(Assignment {
        squares: &squares,
        players: &eligible,
        frame: m.frame(team)?,
        kicking: m
            .setup
            .as_ref()
            .is_some_and(|setup| setup.kicking_team == Some(team)),
        must_field: required_captain(m, team),
    }))
}

fn pick_players(m: &Match, team: TeamId, slots: &[FormationPosition]) -> Vec<Option<PlayerId>> {
    let eligible: Vec<PlayerId> = get_eligible_players(m, team)
        .into_iter()
        .map(|player| player.id)
        .collect();
    let mut used: Vec<PlayerId> = Vec::new();
    let mut picks = Vec::with_capacity(slots.len());
    for (index, slot) in slots.iter().enumerate() {
        let named = eligible
            .iter()
            .find(|player| **player == slot.player)
            .or_else(|| eligible.get(index));
        let free = named.filter(|player| !used.contains(player));
        let pick = free
            .or_else(|| eligible.iter().find(|player| !used.contains(player)))
            .copied();
        used.extend(pick);
        picks.push(pick);
    }
    let captain = required_captain(m, team).filter(|captain| !used.contains(captain));
    if captain.is_some()
        && let Some(last) = picks.iter_mut().rev().find(|pick| pick.is_some())
    {
        *last = captain;
    }
    picks
}

pub fn apply_formation(
    m: &mut Match,
    team: TeamId,
    formation: &[FormationPosition],
) -> Flow<SetupFormationResult> {
    m.notes.last_setup_error = None;
    if let Some(reason) = why_no_formation(m, team) {
        refuse(m, reason)?;
        let skipped = Vec::from([SkippedSlot {
            player: None,
            reason: reason.into(),
        }]);
        let known = m
            .setup
            .as_ref()
            .and_then(|setup| setup.teams.get(team))
            .cloned();
        let status = known.unwrap_or_else(|| empty_setup_status(team));
        return Ok(SetupFormationResult {
            placed: Vec::new(),
            skipped,
            status,
        });
    }
    clear_team_placements(m, team)?;
    let slots = formation_slots(m, team, formation)?;
    let picks = pick_players(m, team, &slots);
    let (mut placed, mut skipped) = (Vec::new(), Vec::new());
    for (slot, pick) in slots.iter().zip(picks) {
        match place_formation_slot(m, slot, pick)? {
            Ok(player) => placed.push(player),
            Err(slot) => skipped.push(slot),
        }
    }
    let status = update_status(m, team)?;
    emit_status(m, team)?;
    Ok(SetupFormationResult {
        placed,
        skipped,
        status,
    })
}

fn place_formation_slot(
    m: &mut Match,
    slot: &FormationPosition,
    pick: Option<PlayerId>,
) -> Flow<Result<PlayerId, SkippedSlot>> {
    let Some(player) = pick else {
        let reason = "No available player for this preset square.".into();
        return Ok(Err(SkippedSlot {
            player: None,
            reason,
        }));
    };
    if place_player(m, player, Square::of(slot.x, slot.y))? {
        return Ok(Ok(player));
    }
    let reason = m
        .notes
        .last_setup_error
        .clone()
        .unwrap_or_else(|| "Illegal preset placement.".into());
    Ok(Err(SkippedSlot {
        player: Some(player),
        reason,
    }))
}

fn confirm_swarm(m: &mut Match, team: TeamId) -> Flow<bool> {
    if swarm_of(m, team).is_none() || !update_status(m, team)?.can_confirm {
        return refuse(m, "The Swarming formation is not legal.");
    }
    m.emit(Event::SetupConfirmed(team))?;
    advance_swarming(m)?;
    Ok(true)
}

fn first_broken_rule(status: &SetupTeam) -> String {
    let broken = status
        .restrictions
        .iter()
        .find(|rule| rule.satisfiable && !rule.satisfied);
    broken.map_or_else(
        || "Setup is incomplete.".into(),
        |rule| rule.message.clone(),
    )
}

fn bench_the_rest(m: &mut Match, team: TeamId) -> Flow {
    let eligible = get_eligible_players(m, team).into_iter();
    let benched: Vec<PlayerId> = eligible
        .filter(|player| player.at.is_none())
        .map(|player| player.id)
        .collect();
    benched
        .into_iter()
        .try_for_each(|player| move_player_to_box_quietly(m, player, PlayerDestination::Reserves))
}

pub fn confirm_setup(m: &mut Match, team: TeamId) -> Flow<bool> {
    m.notes.last_setup_error = None;
    if !is_setting_up(m, team) {
        return refuse(
            m,
            "Only the team currently setting up may confirm its formation.",
        );
    }
    ensure_setup_state(m)?;
    if is_swarming(m) {
        return confirm_swarm(m, team);
    }
    if is_confirmed(m, team) {
        return refuse(m, "This team's formation is already confirmed.");
    }
    let status = update_status(m, team)?;
    if !status.can_confirm {
        return refuse(m, first_broken_rule(&status));
    }
    bench_the_rest(m, team)?;
    ensure_setup_state(m)?.confirmed.push(team);
    m.emit(Event::SetupConfirmed(team))?;
    after_confirmed(m)?;
    Ok(true)
}

fn after_confirmed(m: &mut Match) -> Flow {
    if m.teams.len() > 2 {
        return m.seat_set_up();
    }
    let setup = ensure_setup_state(m)?;
    let (kicking, receiving) = (setup.kicking_team, setup.receiving_team);
    if m.sub_phase == Some(SubPhase::SetupKicking) {
        m.wait(NEXT_COACH_MS);
        return receiving.map_or(Ok(()), |team| hand_to(m, team, SubPhase::SetupReceiving));
    }
    if m.sub_phase == Some(SubPhase::SetupReceiving) {
        let pending = kicking.into_iter().chain(receiving).collect();
        ensure_setup_state(m)?.swarming = Some(Swarming {
            pending,
            teams: Table::default(),
        });
        return advance_swarming(m);
    }
    Ok(())
}

fn next_to_swarm(m: &mut Match) -> Option<TeamId> {
    let pending = &mut m.setup.as_mut()?.swarming.as_mut()?.pending;
    if pending.is_empty() {
        None
    } else {
        Some(pending.remove(0))
    }
}

fn swarm_reserves(m: &Match, team: TeamId) -> i32 {
    let does_swarm = m
        .find_team(team)
        .is_some_and(|team| has_roster_rule(m, team, SWARMING));
    if !does_swarm {
        return 0;
    }
    let eligible = get_eligible_players(m, team).into_iter();
    whole(
        eligible
            .filter(|player| player.at.is_none() && player.has_keyword(KeyWord::Lineman))
            .count(),
    )
}

fn swarm(m: &mut Match, team: TeamId, reserves: i32) -> Flow {
    let roll = m.roll_d3(SWARMING, Some(team))?;
    let base_players = get_formation_positions(m, team)
        .into_iter()
        .map(|position| position.player)
        .collect();
    let setup = ensure_setup_state(m)?;
    let is_kicking = setup.kicking_team == Some(team);
    if let Some(swarming) = &mut setup.swarming {
        swarming.teams.set(team, SwarmTeam { roll, base_players });
    }
    give_pitch_to(
        m,
        team,
        if is_kicking {
            SubPhase::SetupKicking
        } else {
            SubPhase::SetupReceiving
        },
    )?;
    let name = m.team(team)?.name();
    let extra = roll.min(reserves);
    let line = format!(
        "{name}: Swarming rolled {roll}. Up to {extra} reserve Linemen may join the pitch."
    );
    m.emit(Event::GameLog(line))?;
    emit_setup_phase(m, Some(team))?;
    emit_status(m, team)
}

fn advance_swarming(m: &mut Match) -> Flow {
    if !is_swarming(m) {
        return Ok(());
    }
    while let Some(team) = next_to_swarm(m) {
        let reserves = swarm_reserves(m, team);
        if reserves > 0 {
            return swarm(m, team, reserves);
        }
    }
    let setup = ensure_setup_state(m)?;
    setup.current_team = None;
    m.active_team = setup.receiving_team;
    m.start_kickoff()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ConcessionChoice {
    Concede,
    PlayOn,
}

pub fn resolve_concession(m: &mut Match, team: TeamId, choice: ConcessionChoice) -> Flow<bool> {
    m.notes.last_setup_error = None;
    if !is_setting_up(m, team) || !is_concession_pending(m, team) {
        return refuse(
            m,
            "No pre-setup concession decision is pending for that team.",
        );
    }
    let mut status = update_status(m, team)?;
    status.concession = match choice {
        ConcessionChoice::Concede => Concession::Conceded,
        ConcessionChoice::PlayOn => Concession::Continue,
    };
    ensure_setup_state(m)?.teams.set(team, status);
    match choice {
        ConcessionChoice::Concede => concede(m, team)?,
        ConcessionChoice::PlayOn => play_on(m, team)?,
    }
    Ok(true)
}

fn tell_concession(m: &mut Match, team: TeamId, choice: ConcessionChoice) -> Flow {
    let conceded = choice == ConcessionChoice::Concede;
    m.emit(Event::SetupConcessionResolved(SetupConcessionResolved {
        team,
        conceded,
        penalty_free: true,
    }))
}

fn concede(m: &mut Match, team: TeamId) -> Flow {
    m.phase = Phase::GameOver;
    m.active_team = None;
    m.result = Some(MatchResult {
        reason: Ending::Concession,
        conceding_team: Some(team),
        penalties: None,
    });
    ensure_setup_state(m)?.current_team = None;
    tell_concession(m, team, ConcessionChoice::Concede)?;
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::GameOver,
        sub_phase: None,
        active_team: None,
    }))
}

fn play_on(m: &mut Match, team: TeamId) -> Flow {
    update_status(m, team)?;
    tell_concession(m, team, ConcessionChoice::PlayOn)?;
    emit_status(m, team)
}

pub fn reset_for_new_drive(m: &mut Match) -> Flow {
    m.setup = None;
    m.notes.reported_no_available_players.clear();
    for player in m.everyone_ids() {
        m.player_mut(player)?.has_acted = false;
        return_to_dugout(m, player)?;
    }
    Ok(())
}
