use alloc::{string::String, vec::Vec};

use crate::{
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    rules::team_rerolls::team_rerolls_left,
    state::{
        player::Player,
        team::Team,
        turn::{BallSlot, Spend, Turn},
        words::Phase,
    },
    wire::{Field, Names, Read, Wire, always},
};

struct Out<'a> {
    record: Record,
    names: &'a Names,
}

impl Out<'_> {
    fn put<T: Wire>(&mut self, key: &'static str, value: &T) {
        let field = Field { key, names: self.names };
        always::put(&mut self.record, value, field);
    }

    fn maybe<T: Wire>(&mut self, key: &'static str, value: Option<&T>) {
        if let Some(value) = value {
            self.put(key, value);
        }
    }

    fn flags(&mut self, flags: &[(&'static str, bool)]) {
        for (key, _) in flags.iter().filter(|(_, is_set)| *is_set) {
            self.put(key, &true);
        }
    }
}

const PAIR: usize = 2;
const SAVE_VERSION: i32 = 1;
const DICE_VERSION: i32 = 1;

const fn out(names: &Names) -> Out<'_> {
    Out { record: Record::new(), names }
}

fn team_or_blank(team: Option<TeamId>, names: &Names) -> Json {
    team.map_or_else(|| Json::Text(String::new()), |team| team.to_json(names))
}

fn put_spend(spend: &Spend, into: &mut Out) {
    into.put("hasBlitzed", &!spend.blitzed.is_empty());
    into.put("hasPassed", &(spend.passes > 0));
    into.put("hasHandedOff", &(spend.hand_offs > 0));
    into.put("hasFouled", &!spend.fouled.is_empty());
    if into.names.teams.len() > PAIR {
        into.put("spend", spend);
    }
}

fn turn_json(turn: &Turn, names: &Names) -> Json {
    let mut into = out(names);
    into.put("teamId", &team_or_blank(turn.team, names));
    into.put("turnNumber", &turn.number);
    into.put("isHalf2", &turn.is_half2);
    into.put("activatedPlayerIds", &turn.activated);
    put_spend(&turn.spend, &mut into);
    into.put("hasThrownTeamMate", &turn.has_thrown_team_mate);
    into.put("hasKickedTeamMate", &turn.has_kicked_team_mate);
    into.put("hasThrownBomb", &turn.has_thrown_bomb);
    into.put("movementUsed", &turn.movement_used);
    into.maybe("scoringTeamIds", turn.scoring_teams.as_ref());
    into.flags(&[
        ("extraTime", turn.extra_time),
        ("hasPunted", turn.has_punted),
        ("hasSecuredBall", turn.has_secured_ball),
        ("endsAfterActivation", turn.ends_after_activation),
    ]);
    Json::Record(into.record)
}

fn player_json(player: &Player, turn: &Turn, names: &Names) -> Json {
    let mut into = out(names);
    into.put("id", &player.id);
    into.put("name", &player.card.name);
    into.put("teamId", &player.team);
    into.put("number", &player.card.number);
    into.put("positionName", &player.card.position);
    into.put("position", &player.at);
    into.put("status", &player.status);
    into.put("stats", &player.stats);
    let skills: Vec<Json> = player.skills.iter().map(|known| known.skill.to_json(names)).collect();
    into.put("skills", &skills);
    into.put("conditions", &player.conditions.clone().unwrap_or_default());
    into.put("movementUsed", &turn.movement_used.count(player.id));
    Json::Record(into.record)
}

fn put_balls(balls: &[BallSlot], into: &mut Out) {
    let squares: Vec<_> = balls.iter().map(|slot| slot.at).collect();
    into.put("ballPosition", &squares.first().copied().flatten());
    if let Some(extra) = squares.get(1..).filter(|extra| !extra.is_empty()) {
        into.put("extraBalls", &extra.to_vec());
        let stray = balls.iter().position(|slot| slot.is_stray);
        into.maybe("strayBall", stray.and_then(|place| u8::try_from(place).ok()).as_ref());
    }
}

impl Match {
    fn put_rerolls(&self, into: &mut Out) {
        into.maybe("bribes", self.bribes.as_ref());
        into.maybe("weatherReady", self.weather_ready.as_ref());
        into.maybe("teamRerollsUsed", self.team_rerolls_used.as_ref());
        into.maybe("leaderRerolls", self.leader_rerolls.as_ref());
        into.maybe("veteranRerollsUsed", self.veteran_rerolls_used.as_ref());
        into.maybe("briberyRerollsUsed", self.bribery_rerolls_used.as_ref());
    }

    fn put_drive(&self, into: &mut Out) {
        into.maybe("driveEffects", self.drive_effects.as_ref());
        into.maybe("lostBall", self.lost_ball.as_ref());
        into.maybe("stallingPlayerIds", self.stalling.as_ref());
        into.maybe("seriousKnockoutIds", self.serious_knockouts.as_ref());
        into.maybe("turnUsage", self.turn_usage.as_ref());
        into.maybe("raisedDead", self.raised_dead.as_ref());
        into.maybe("fanFactors", self.fan_factors.as_ref());
    }

    fn put_extras(&self, into: &mut Out) {
        into.maybe("inducements", self.inducements.as_ref());
        into.maybe("pregameInducements", self.pregame.as_ref());
        into.maybe("matchInducements", self.match_inducements.as_ref());
        into.maybe("kick", self.kick.as_ref());
        into.maybe("result", self.result.as_ref());
        into.flags(&[
            ("knockout", self.is_knockout),
            ("paysWinnings", self.pays_winnings),
            ("competition", self.is_competition),
        ]);
        if self.is_format_named {
            into.put("gameType", &self.format.game_type);
            into.put("venue", &self.format.venue);
        }
    }

    fn teams_json(&self, names: &Names) -> Vec<Json> {
        self.teams
            .iter()
            .map(|team| {
                let mut into = out(names);
                into.put("id", &team.id);
                into.put("name", &team.card.name);
                into.put("rerolls", &team_rerolls_left(self, team));
                let players: Vec<Json> =
                    self.squad(team.id).map(|player| player_json(player, &self.turn, names)).collect();
                into.put("players", &players);
                Json::Record(into.record)
            })
            .collect()
    }

    fn board<'a>(&self, names: &'a Names) -> Out<'a> {
        let mut into = out(names);
        into.put("phase", &self.phase);
        into.put("subPhase", &self.sub_phase);
        into.put("activeTeamId", &self.active_team);
        into.put("turn", &turn_json(&self.turn, names));
        into.put("score", &self.score);
        into.maybe("points", self.points.as_ref());
        self.put_rerolls(&mut into);
        self.put_drive(&mut into);
        self.put_extras(&mut into);
        into.put("weather", &self.weather);
        put_balls(&self.balls, &mut into);
        into.put("activePlayer", &self.active);
        into.put("setup", &self.setup);
        into.put("teams", &self.teams_json(names));
        into
    }

    #[must_use]
    pub fn snapshot(&self, names: &Names) -> Json {
        let mut into = self.board(names);
        into.put("turnManager", &self.turns);
        Json::Record(into.record)
    }

    fn drive_kicking_team(&self) -> Option<TeamId> {
        let is_setting_up = matches!(self.phase, Phase::Setup | Phase::Kickoff);
        let setup = self.setup.as_ref().filter(|_| is_setting_up).and_then(|setup| setup.kicking_team);
        let kicking = self.kick.as_ref().map(|kick| kick.kicking_team).or(setup);
        kicking.or(self.turns.drive_kicking_team).or(self.first_kicking_team)
    }

    fn drive_json(&self, names: &Names) -> Json {
        let kicking = self.drive_kicking_team().unwrap_or(TeamId::FIRST);
        let receiving = if kicking == TeamId::FIRST { TeamId::SECOND } else { TeamId::FIRST };
        let mut into = out(names);
        into.put("kickingTeamId", &kicking);
        into.put("receivingTeamId", &receiving);
        into.put("half", &if self.turn.is_half2 { 2_i32 } else { 1_i32 });
        Json::Record(into.record)
    }

    fn rosters_json(&self, names: &Names) -> Vec<Json> {
        let roster = |team: &Team| {
            let players = self.squad(team.id).map(|player| player.to_json(names)).collect();
            team.to_json(players, names)
        };
        self.teams.iter().map(roster).collect()
    }

    pub fn match_save(&self, saved_at: i64) -> Read<Json> {
        if self.pregame.as_ref().is_some_and(|pregame| pregame.resolving == Some(true)) {
            return Err("Finish pregame choices before saving and leaving.".into());
        }
        let names = &self.names();
        let mut into = out(names);
        into.put("version", &SAVE_VERSION);
        into.put("savedAt", &saved_at);
        into.put("snapshot", &Json::Record(self.board(names).record));
        into.put("teams", &self.rosters_json(names));
        into.put("drive", &self.drive_json(names));
        into.put("rng", &self.dice_json(names));
        into.put("matchStats", &self.stats);
        into.put("turnManager", &self.turns);
        Ok(Json::Record(into.record))
    }

    #[must_use]
    pub fn online_state(&self) -> Json {
        let names = &self.names();
        let mut into = out(names);
        into.put("snapshot", &self.snapshot(names));
        into.put("teams", &self.rosters_json(names));
        into.put("pending", &self.pending);
        into.put("rng", &self.dice_json(names));
        into.put("matchStats", &self.stats);
        Json::Record(into.record)
    }

    fn dice_json(&self, names: &Names) -> Json {
        let mut into = out(names);
        into.put("version", &DICE_VERSION);
        into.put("initialSeed", &self.dice.initial());
        into.put("currentSeed", &self.dice.current());
        Json::Record(into.record)
    }

    #[must_use]
    pub fn whole_state(&self) -> Json {
        let names = &self.names();
        let mut into = out(names);
        into.put("snapshot", &self.snapshot(names));
        into.put("pending", &self.pending);
        into.put("rng", &self.dice_json(names));
        into.put("stats", &self.stats);
        Json::Record(into.record)
    }
}
