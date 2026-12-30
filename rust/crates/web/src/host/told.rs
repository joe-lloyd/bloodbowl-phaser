use std::rc::Rc;

use domain::{
    game::Match,
    json::{Json, Record},
    state::{
        player::Player,
        team::Team,
        turn::{MatchStats, TurnManagerState},
    },
    wire::{Names, Wire},
};

#[derive(Default)]
pub(super) struct Told {
    state: Record,
    players: Vec<Player>,
    teams: Vec<Team>,
    stats: Option<MatchStats>,
    turns: Option<TurnManagerState>,
    pending: Option<Json>,
    last: Option<Rc<Match>>,
}

fn news<T: Wire + Clone + PartialEq>(
    known: &mut Option<T>,
    now: &T,
    names: &Names,
) -> Option<Json> {
    if known.as_ref() == Some(now) {
        return None;
    }
    *known = Some(now.clone());
    Some(now.to_json(names))
}

fn team_json(team: &Team, names: &Names) -> Json {
    let Json::Record(mut record) = team.to_json(Vec::new(), names) else {
        return Json::Null;
    };
    record.remove("players");
    record.insert("playerIds".into(), team.players.to_json(names));
    Json::Record(record)
}

impl Told {
    fn state_news(&mut self, game: &Match, names: &Names) -> [Option<(&'static str, Json)>; 2] {
        let now = game.state_without_teams(names);
        let changed: Record = now
            .iter()
            .filter(|(key, value)| self.state.get(*key) != Some(*value))
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect();
        let gone: Vec<Json> = self
            .state
            .keys()
            .filter(|key| !now.contains_key(*key))
            .map(|key| Json::Text(key.clone()))
            .collect();
        self.state = now;
        [
            (!changed.is_empty()).then_some(("state", Json::Record(changed))),
            (!gone.is_empty()).then_some(("gone", Json::List(gone))),
        ]
    }

    fn player_news(&mut self, game: &Match, names: &Names) -> Option<(&'static str, Json)> {
        let changed: Vec<Json> = game
            .players
            .iter()
            .filter(|player| self.players.get(player.id.place()) != Some(*player))
            .map(|player| player.to_json(names))
            .collect();
        if changed.is_empty() {
            return None;
        }
        self.players.clone_from(&game.players);
        Some(("players", Json::List(changed)))
    }

    fn team_news(&mut self, game: &Match, names: &Names) -> Option<(&'static str, Json)> {
        if self.teams == game.teams {
            return None;
        }
        self.teams.clone_from(&game.teams);
        let teams = game.teams.iter().map(|team| team_json(team, names));
        Some(("teams", Json::List(teams.collect())))
    }

    pub(super) fn changes(&mut self, seen: Rc<Match>) -> Option<Json> {
        let is_known = |last: &Rc<Match>| Rc::ptr_eq(last, &seen);
        if self.last.as_ref().is_some_and(is_known) {
            return None;
        }
        let game = &*Rc::clone(self.last.insert(seen));
        let names = &game.names();
        let pending = game.pending.to_json(names);
        let is_news = self.pending.as_ref() != Some(&pending);
        self.pending = Some(pending.clone());
        let stats = news(&mut self.stats, &game.stats, names);
        let turns = news(&mut self.turns, &game.turns, names);
        let changes: Record = self
            .state_news(game, names)
            .into_iter()
            .chain([
                self.player_news(game, names),
                self.team_news(game, names),
                stats.map(|stats| ("matchStats", stats)),
                turns.map(|turns| ("turnManager", turns)),
                is_news.then_some(("pending", pending)),
            ])
            .flatten()
            .map(|(key, value)| (key.to_owned(), value))
            .collect();
        (!changes.is_empty()).then_some(Json::Record(changes))
    }
}
