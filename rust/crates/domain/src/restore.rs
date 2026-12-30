use alloc::{format, vec::Vec};

pub use crate::game::Rulebook;
use crate::{
    dice::Dice,
    game::{Library, Match},
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    square::Square,
    squads::{Squads, list_at, squads},
    state::{
        player::Condition,
        questions::Pending,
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
    json.get(key).and_then(Json::record).ok_or_else(|| format!("the save has no {key}"))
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

fn saved_spend(from: &Source, rivals: &[TeamId]) -> Read<Spend> {
    if let Some(spend) = from.maybe("spend")? {
        return Ok(spend);
    }
    let against = |has_spent: bool| if has_spent { rivals.to_vec() } else { Vec::new() };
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
    let rivals: Vec<TeamId> = seats.filter(|seat| Some(*seat) != team).collect();
    Ok(Turn {
        team,
        number: from.need("turnNumber")?,
        is_half2: from.flag("isHalf2")?,
        extra_time: from.flag("extraTime")?,
        activated: from.need("activatedPlayerIds")?,
        spend: saved_spend(&from, &rivals)?,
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

fn saved_kicking_team(save: &Json, names: &Names) -> Read<Option<TeamId>> {
    let drive = save.get("drive").and_then(Json::record);
    drive.map_or(Ok(None), |record| Source { record, names }.maybe("kickingTeamId"))
}

fn read_frame(game: &mut Match, from: &Source) -> Read<()> {
    game.phase = from.need("phase")?;
    game.sub_phase = from.maybe("subPhase")?;
    game.active_team = from.maybe("activeTeamId")?;
    game.score = from.need("score")?;
    game.points = from.maybe("points")?;
    game.is_knockout = from.flag("knockout")?;
    game.pays_winnings = from.flag("paysWinnings")?;
    game.is_competition = from.flag("competition")?;
    game.weather = from.need("weather")?;
    game.balls = saved_balls(from)?;
    game.active = from.maybe("activePlayer")?;
    game.setup = from.maybe("setup")?;
    game.kick = from.maybe("kick")?;
    game.result = from.maybe("result")?;
    Ok(())
}

fn read_rerolls(game: &mut Match, from: &Source) -> Read<()> {
    game.bribes = from.maybe("bribes")?;
    game.weather_ready = from.maybe("weatherReady")?;
    game.team_rerolls_used = from.maybe("teamRerollsUsed")?;
    game.leader_rerolls = from.maybe("leaderRerolls")?;
    game.veteran_rerolls_used = from.maybe("veteranRerollsUsed")?;
    game.bribery_rerolls_used = from.maybe("briberyRerollsUsed")?;
    Ok(())
}

fn read_drive(game: &mut Match, from: &Source) -> Read<()> {
    game.stalling = from.maybe("stallingPlayerIds")?;
    game.serious_knockouts = from.maybe("seriousKnockoutIds")?;
    game.drive_effects = from.maybe("driveEffects")?;
    game.lost_ball = from.maybe("lostBall")?;
    game.turn_usage = from.maybe("turnUsage")?;
    game.raised_dead = from.maybe("raisedDead")?;
    game.fan_factors = from.maybe("fanFactors")?;
    game.inducements = from.maybe("inducements")?;
    game.pregame = from.maybe("pregameInducements")?;
    game.match_inducements = from.maybe("matchInducements")?;
    Ok(())
}

fn saved_squads(save: &Json, snapshot: &Json, library: &Library) -> Read<Squads> {
    let mut squads = squads(list_at(save, "teams")?, library)?;
    for team in list_at(snapshot, "teams")? {
        for seen in list_at(team, "players")? {
            apply_seen(&mut squads, seen)?;
        }
    }
    Ok(squads)
}

pub fn restore(save: &Json, rulebook: Rulebook) -> Read<Match> {
    let snapshot = save.get("snapshot").ok_or("the save has no snapshot")?;
    let Squads { names, teams, players } = saved_squads(save, snapshot, &rulebook.library)?;
    let from = Source { record: snapshot.record().ok_or("the snapshot is not a record")?, names: &names };
    let whole = Source { record: save.record().ok_or("the save is not a record")?, names: &names };
    let game_type: Option<MatchType> = from.maybe("gameType")?;
    let venue: Option<Venue> = from.maybe("venue")?;
    let mut game = Match::blank(rulebook, Format::of(game_type, venue), (teams, players));
    game.is_format_named = game_type.is_some();
    game.turn = saved_turn(record_at(snapshot, "turn")?, &names)?;
    read_frame(&mut game, &from)?;
    read_rerolls(&mut game, &from)?;
    read_drive(&mut game, &from)?;
    game.turns = whole.maybe("turnManager")?.or(from.maybe("turnManager")?).unwrap_or_default();
    game.stats = whole.need("matchStats")?;
    game.dice = saved_dice(save)?;
    game.first_kicking_team = saved_kicking_team(save, &names)?;
    Ok(game)
}

pub fn restore_pending(save: &Json, game: &Match) -> Read<Option<Pending>> {
    let names = game.names();
    let from = Source { record: save.record().ok_or("the state is not a record")?, names: &names };
    from.maybe("pending")
}
