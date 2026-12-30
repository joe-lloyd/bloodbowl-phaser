use coach::board::steps_to_score;
use domain::{
    events::Event,
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    rules::team_rerolls::team_rerolls_left,
    square::Square,
    state::{player::Player, words::Status},
    wire::Wire as _,
};

fn side(team: Option<TeamId>) -> Json {
    Json::Whole(team.map_or(-1, |id| i64::from(id != TeamId::FIRST)))
}

fn mover(game: &Match) -> i32 {
    game.active
        .as_ref()
        .and_then(|a| game.find(a.player))
        .map_or(0, |p| {
            i32::from(p.stats.ma) - game.turn.movement_used.count(p.id)
        })
}

fn goals(game: &Match, at: Option<Square>) -> Json {
    let distance = |team| {
        at.zip(game.frame(team).ok())
            .map_or(0, |(s, frame)| steps_to_score(frame, s) + 1)
    };
    Json::List(
        game.teams
            .iter()
            .map(|t| Json::Whole(i64::from(distance(t.id))))
            .collect(),
    )
}

fn carrier(game: &Match) -> Option<&Player> {
    let slot = game.balls.first().filter(|b| !b.is_stray)?;
    game.player_at(slot.at?).filter(|p| p.is(Status::Active))
}

pub(super) fn read(game: &Match) -> Json {
    let names = game.names();
    let halves = if game.turn.is_half2 { 1 } else { 2 };
    let remaining = halves * game.format.rules.turns_per_half - game.turn.number;
    let lead = game.score.count(TeamId::FIRST) - game.score.count(TeamId::SECOND);
    let at = game.balls.first().and_then(|b| b.at);
    let owner = carrier(game);
    let rerolls = game
        .teams
        .iter()
        .map(|team| team_rerolls_left(game, team).to_json(&names))
        .collect();
    Json::Record(Record::from([
        ("turnsLeft".into(), remaining.to_json(&names)),
        ("activeSide".into(), side(game.active_team)),
        (
            "acted".into(),
            Json::Whole(i64::try_from(game.turn.activated.len()).unwrap_or_default()),
        ),
        ("moveLeft".into(), mover(game).to_json(&names)),
        (
            "lead".into(),
            Json::List(vec![lead.to_json(&names), (-lead).to_json(&names)]),
        ),
        ("rerolls".into(), Json::List(rerolls)),
        ("ball".into(), at.map_or(Json::Null, |s| s.to_json(&names))),
        ("toGoal".into(), goals(game, at)),
        (
            "carrier".into(),
            owner.map_or(Json::Null, |p| p.id.to_json(&names)),
        ),
        ("carrierSide".into(), side(owner.map(|p| p.team))),
    ]))
}

fn named<'a>(game: &'a Match, roll: &str) -> Option<&'a Player> {
    let (_, name) = roll.strip_suffix(')')?.rsplit_once('(')?;
    let mut found = game.everyone().filter(|p| p.name() == name);
    let first = found.next()?;
    found.next().is_none().then_some(first)
}

pub(super) fn positions(game: &Match, event: &Event) -> Option<Json> {
    let mut positions = Record::new();
    let names = game.names();
    let mut mark = |p: &Player| {
        if let Some(at) = p.at {
            positions.insert(p.card.key.to_string(), at.to_json(&names));
        }
    };
    if let Event::BlockDiceRolled(block) = event {
        mark(game.find(block.attacker)?);
        mark(game.find(block.defender)?);
    } else if let Event::DiceRoll(roll) = event {
        if let Some(p) = named(game, &roll.roll_type) {
            mark(p);
        }
    } else if let Event::ArmorRolled(roll) = event {
        if let Some(p) = named(game, &roll.roll_type) {
            mark(p);
        }
    } else {
        return None;
    }
    Some(Json::Record(positions))
}
