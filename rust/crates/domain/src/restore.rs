use alloc::{format, sync::Arc, vec::Vec};

use crate::{
    dice::Dice,
    game::{Answers, Calls, Library, Marks, Match, Voice, Work},
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    square::Square,
    state::{
        blocks::BlockState,
        flight::FlightState,
        notes::Notes,
        player::{Condition, Player},
        team::Team,
        turn::{BallId, BallSlot, Spend, Turn},
        words::{MatchType, Status, Venue},
    },
    variants::Format,
    wire::{Field, Names, Read, Wire, always, filled, flag, maybe},
};

struct Source<'a> {
    record: &'a Record,
    names: &'a Names,
}

impl Source<'_> {
    const fn field(&self, key: &'static str) -> Field<'_> {
        Field { key, names: self.names }
    }

    fn need<T: Wire>(&self, key: &'static str) -> Read<T> {
        always::take(self.record, self.field(key))
    }

    fn maybe<T: Wire>(&self, key: &'static str) -> Read<Option<T>> {
        maybe::take(self.record, self.field(key))
    }

    fn filled<T: Wire + Default>(&self, key: &'static str) -> Read<T> {
        filled::take(self.record, self.field(key))
    }

    fn flag(&self, key: &'static str) -> Read<bool> {
        flag::take(self.record, self.field(key))
    }
}

fn record_at<'a>(json: &'a Json, key: &str) -> Read<&'a Record> {
    json.get(key)
        .and_then(Json::record)
        .ok_or_else(|| format!("the save has no {key}"))
}

fn list_at<'a>(json: &'a Json, key: &str) -> Read<&'a [Json]> {
    json.get(key)
        .and_then(Json::list)
        .ok_or_else(|| format!("the save has no list of {key}"))
}

fn key_of(json: &Json) -> Read<Arc<str>> {
    json.get("id")
        .and_then(Json::text)
        .map(Arc::from)
        .ok_or_else(|| "a team or player has no id".into())
}

struct Squads {
    names: Names,
    teams: Vec<Team>,
    players: Vec<Player>,
}

fn names_in(teams: &[Json], library: &Library) -> Read<Names> {
    let mut names = Names { book: Arc::clone(&library.book), ..Names::default() };
    for team in teams {
        names.teams.push(key_of(team)?);
        for player in list_at(team, "players")? {
            names.players.push(key_of(player)?);
        }
    }
    Ok(names)
}

fn squads(saved: &[Json], library: &Library) -> Read<Squads> {
    let names = names_in(saved, library)?;
    let mut teams = Vec::new();
    let mut players = Vec::new();
    for (seat, json) in saved.iter().enumerate() {
        let id = TeamId::at(seat).ok_or("too many teams")?;
        let mut team = Team::from_json(json, id, &names)?;
        for player in list_at(json, "players")? {
            let id = PlayerId::at(players.len()).ok_or("too many players")?;
            players.push(Player { id, ..Player::from_json(player, &names)? });
            team.players.push(id);
        }
        teams.push(team);
    }
    Ok(Squads { names, teams, players })
}

fn apply_seen(squads: &mut Squads, seen: &Json) -> Read<()> {
    let from = Source { record: seen.record().ok_or("a player is not a record")?, names: &squads.names };
    let id: PlayerId = from.need("id")?;
    let status: Status = from.need("status")?;
    let at: Option<Square> = from.maybe("position")?;
    let conditions: Vec<Condition> = from.need("conditions")?;
    if let Some(player) = squads.players.get_mut(id.place()) {
        player.status = status;
        player.at = at;
        player.conditions = Some(conditions);
    }
    Ok(())
}

fn saved_spend(from: &Source, rivals: Vec<TeamId>) -> Read<Spend> {
    if let Some(spend) = from.maybe("spend")? {
        return Ok(spend);
    }
    let against = |has_spent: bool| if has_spent { rivals.clone() } else { Vec::new() };
    Ok(Spend {
        blitzed: against(from.flag("hasBlitzed")?),
        fouled: against(from.flag("hasFouled")?),
        passes: i32::from(from.flag("hasPassed")?),
        hand_offs: i32::from(from.flag("hasHandedOff")?),
        ..Spend::default()
    })
}

fn saved_turn(record: &Record, names: &Names) -> Read<Turn> {
    let from = Source { record, names };
    let team = record.get("teamId").and_then(|json| TeamId::from_json(json, names).ok());
    let seats = (0..names.teams.len()).filter_map(TeamId::at);
    let rivals = seats.filter(|seat| Some(*seat) != team).collect();
    Ok(Turn {
        team,
        number: from.need("turnNumber")?,
        is_half2: from.flag("isHalf2")?,
        extra_time: from.flag("extraTime")?,
        activated: from.need("activatedPlayerIds")?,
        spend: saved_spend(&from, rivals)?,
        has_thrown_team_mate: from.flag("hasThrownTeamMate")?,
        has_kicked_team_mate: from.flag("hasKickedTeamMate")?,
        has_thrown_bomb: from.flag("hasThrownBomb")?,
        has_punted: from.flag("hasPunted")?,
        has_secured_ball: from.flag("hasSecuredBall")?,
        ends_after_activation: from.flag("endsAfterActivation")?,
        scoring_teams: from.maybe("scoringTeamIds")?,
        movement_used: from.need("movementUsed")?,
    })
}

fn saved_balls(from: &Source) -> Read<Vec<BallSlot>> {
    let stray: Option<BallId> = from.maybe("strayBall")?;
    let mut squares: Vec<Option<Square>> = Vec::from([from.maybe("ballPosition")?]);
    squares.extend(from.filled::<Vec<Option<Square>>>("extraBalls")?.into_iter().take(1));
    let slot = |(ball, at): (BallId, Option<Square>)| BallSlot {
        at,
        is_stray: at.is_some() && stray == Some(ball),
    };
    Ok((0..).zip(squares).map(slot).collect())
}

fn saved_dice(save: &Json) -> Read<Dice> {
    let names = Names::default();
    let from = Source { record: record_at(save, "rng")?, names: &names };
    Ok(Dice::resumed(from.need("initialSeed")?, from.need("currentSeed")?))
}

pub struct Rulebook {
    pub calls: &'static Calls,
    pub library: Arc<Library>,
}

pub fn restore(save: &Json, rulebook: Rulebook) -> Read<Match> {
    let snapshot = save.get("snapshot").ok_or("the save has no snapshot")?;
    let mut squads = squads(list_at(save, "teams")?, &rulebook.library)?;
    for team in list_at(snapshot, "teams")? {
        for seen in list_at(team, "players")? {
            apply_seen(&mut squads, seen)?;
        }
    }
    let Squads { names, teams, players } = squads;
    let record = snapshot.record().ok_or("the snapshot is not a record")?;
    let from = Source { record, names: &names };
    let whole = Source { record: save.record().ok_or("the save is not a record")?, names: &names };
    let game_type: Option<MatchType> = from.maybe("gameType")?;
    let venue: Option<Venue> = from.maybe("venue")?;
    Ok(Match {
        calls: rulebook.calls,
        library: rulebook.library,
        format: Format::of(game_type, venue),
        is_format_named: game_type.is_some(),
        phase: from.need("phase")?,
        sub_phase: from.maybe("subPhase")?,
        active_team: from.maybe("activeTeamId")?,
        turn: saved_turn(record_at(snapshot, "turn")?, &names)?,
        score: from.need("score")?,
        points: from.maybe("points")?,
        is_knockout: from.flag("knockout")?,
        pays_winnings: from.flag("paysWinnings")?,
        is_competition: from.flag("competition")?,
        weather: from.need("weather")?,
        forecast: None,
        balls: saved_balls(&from)?,
        active: from.maybe("activePlayer")?,
        stalling: from.maybe("stallingPlayerIds")?,
        serious_knockouts: from.maybe("seriousKnockoutIds")?,
        drive_effects: from.maybe("driveEffects")?,
        lost_ball: from.maybe("lostBall")?,
        bribes: from.maybe("bribes")?,
        weather_ready: from.maybe("weatherReady")?,
        team_rerolls_used: from.maybe("teamRerollsUsed")?,
        leader_rerolls: from.maybe("leaderRerolls")?,
        veteran_rerolls_used: from.maybe("veteranRerollsUsed")?,
        bribery_rerolls_used: from.maybe("briberyRerollsUsed")?,
        turn_usage: from.maybe("turnUsage")?,
        raised_dead: from.maybe("raisedDead")?,
        fan_factors: from.maybe("fanFactors")?,
        setup: from.maybe("setup")?,
        inducements: from.maybe("inducements")?,
        pregame: from.maybe("pregameInducements")?,
        match_inducements: from.maybe("matchInducements")?,
        result: from.maybe("result")?,
        kick: from.maybe("kick")?,
        turns: whole.maybe("turnManager")?.unwrap_or_default(),
        stats: whole.need("matchStats")?,
        dice: saved_dice(save)?,
        marks: Marks::default(),
        blocks: BlockState::default(),
        flight: FlightState::default(),
        notes: Notes::default(),
        pending: None,
        held_follow_up: None,
        presentations: 0,
        voice: Voice::Telling,
        log: Vec::new(),
        faults: Vec::new(),
        resumed_at: 0,
        answers: Answers::default(),
        work: Work::default(),
        teams,
        players,
    })
}
