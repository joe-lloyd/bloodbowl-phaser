use alloc::{string::String, vec::Vec};

use crate::{
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    rules::team_rerolls::team_rerolls_left,
    state::{
        player::Player,
        turn::{BallSlot, Turn},
    },
    wire::{Field, Names, Wire, always, flag, maybe},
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

    fn maybe<T: Wire>(&mut self, key: &'static str, value: &Option<T>) {
        let field = Field { key, names: self.names };
        maybe::put(&mut self.record, value, field);
    }

    fn flag(&mut self, key: &'static str, value: bool) {
        let field = Field { key, names: self.names };
        flag::put(&mut self.record, &value, field);
    }
}

const fn out(names: &Names) -> Out<'_> {
    Out { record: Record::new(), names }
}

fn team_or_blank(team: Option<TeamId>, names: &Names) -> Json {
    team.map_or_else(|| Json::Text(String::new()), |team| team.to_json(names))
}

fn turn_json(turn: &Turn, seats: usize, names: &Names) -> Json {
    let mut into = out(names);
    into.put("teamId", &team_or_blank(turn.team, names));
    into.put("turnNumber", &turn.number);
    into.put("isHalf2", &turn.is_half2);
    into.flag("extraTime", turn.extra_time);
    into.put("activatedPlayerIds", &turn.activated);
    into.put("hasBlitzed", &!turn.spend.blitzed.is_empty());
    into.put("hasPassed", &(turn.spend.passes > 0));
    into.put("hasHandedOff", &(turn.spend.hand_offs > 0));
    into.put("hasFouled", &!turn.spend.fouled.is_empty());
    if seats > 2 {
        into.put("spend", &turn.spend);
    }
    into.put("hasThrownTeamMate", &turn.has_thrown_team_mate);
    into.put("hasKickedTeamMate", &turn.has_kicked_team_mate);
    into.put("hasThrownBomb", &turn.has_thrown_bomb);
    into.put("movementUsed", &turn.movement_used);
    into.flag("hasPunted", turn.has_punted);
    into.flag("hasSecuredBall", turn.has_secured_ball);
    into.flag("endsAfterActivation", turn.ends_after_activation);
    into.maybe("scoringTeamIds", &turn.scoring_teams);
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
        into.maybe("strayBall", &stray.and_then(|place| u8::try_from(place).ok()));
    }
}

impl Match {
    fn put_rerolls(&self, into: &mut Out) {
        into.maybe("bribes", &self.bribes);
        into.maybe("weatherReady", &self.weather_ready);
        into.maybe("teamRerollsUsed", &self.team_rerolls_used);
        into.maybe("leaderRerolls", &self.leader_rerolls);
        into.maybe("veteranRerollsUsed", &self.veteran_rerolls_used);
        into.maybe("briberyRerollsUsed", &self.bribery_rerolls_used);
    }

    fn put_drive(&self, into: &mut Out) {
        into.maybe("driveEffects", &self.drive_effects);
        into.maybe("lostBall", &self.lost_ball);
        into.maybe("stallingPlayerIds", &self.stalling);
        into.maybe("seriousKnockoutIds", &self.serious_knockouts);
        into.maybe("turnUsage", &self.turn_usage);
        into.maybe("raisedDead", &self.raised_dead);
        into.maybe("fanFactors", &self.fan_factors);
    }

    fn put_extras(&self, into: &mut Out) {
        into.maybe("inducements", &self.inducements);
        into.maybe("pregameInducements", &self.pregame);
        into.maybe("matchInducements", &self.match_inducements);
        into.maybe("kick", &self.kick);
        into.maybe("result", &self.result);
        into.flag("knockout", self.is_knockout);
        into.flag("paysWinnings", self.pays_winnings);
        into.flag("competition", self.is_competition);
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

    #[must_use]
    pub fn snapshot(&self, names: &Names) -> Json {
        let mut into = out(names);
        into.put("phase", &self.phase);
        into.put("subPhase", &self.sub_phase);
        into.put("activeTeamId", &self.active_team);
        into.put("turn", &turn_json(&self.turn, self.teams.len(), names));
        into.put("score", &self.score);
        into.maybe("points", &self.points);
        self.put_rerolls(&mut into);
        self.put_drive(&mut into);
        self.put_extras(&mut into);
        into.put("weather", &self.weather);
        put_balls(&self.balls, &mut into);
        into.put("activePlayer", &self.active);
        into.put("setup", &self.setup);
        into.put("teams", &self.teams_json(names));
        into.put("turnManager", &self.turns);
        Json::Record(into.record)
    }

    fn dice_json(&self, names: &Names) -> Json {
        let mut into = out(names);
        into.put("version", &1_i32);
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
