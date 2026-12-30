use domain::{
    events::Event,
    game::Match,
    json::{Json, Record},
    skill::Skill,
    state::{
        player::Player,
        words::{ConditionKind, KeyWord, Status},
    },
    wire::{Names, Wire as _},
};

pub(super) const fn measured(event: &Event) -> bool {
    matches!(
        event,
        Event::TurnEnded(_) | Event::PlayerStatusChanged(_) | Event::PlayerKnockedDown(_)
    )
}

fn player(p: &Player, game: &Match, names: &Names) -> Json {
    let standing = p.is(Status::Active);
    let helper =
        standing && !p.has_condition(ConditionKind::Distracted) && !p.has(Skill::ReallyStupid);
    let carrying = standing && p.at.is_some() && p.at == game.balls.first().and_then(|b| b.at);
    Json::List(vec![
        p.id.to_json(names),
        p.team.to_json(names),
        Json::Text(p.name().into()),
        p.at.to_json(names),
        Json::Flag(carrying),
        Json::Flag(helper),
        Json::Flag(p.has_keyword(KeyWord::Thrall)),
    ])
}

fn actor<'a>(game: &'a Match, command: &'a Json) -> Option<&'a str> {
    command
        .get("playerId")
        .or_else(|| command.get("attackerId"))
        .map_or_else(
            || {
                game.active
                    .as_ref()
                    .and_then(|a| game.find(a.player))
                    .map(|p| p.card.key.as_ref())
            },
            Json::text,
        )
}

fn action(game: &Match, command: &Json) -> Json {
    let kind = command.get("type").and_then(Json::text).unwrap_or_default();
    if kind == "declare-action"
        && let Some(chosen) = command.get("action")
    {
        return chosen.clone();
    }
    let declared = game.active.as_ref().and_then(|active| active.action);
    Json::Text(declared.map_or(kind, |a| a.word()).into())
}

fn needs_neighbours(event: &Json) -> bool {
    matches!(
        event.get("name").and_then(Json::text),
        Some("diceRoll" | "skillTriggered")
    )
}

pub(super) fn context(game: &Match, command: &Json, events: &Json) -> Json {
    let names = game.names();
    let id = actor(game, command);
    let all = events
        .list()
        .is_some_and(|items| items.iter().any(needs_neighbours));
    let players = game
        .everyone()
        .filter(|p| all || Some(p.card.key.as_ref()) == id)
        .map(|p| player(p, game, &names))
        .collect();
    Json::Record(Record::from([
        ("players".into(), Json::List(players)),
        (
            "actor".into(),
            id.map_or(Json::Null, |v| Json::Text(v.into())),
        ),
        ("action".into(), action(game, command)),
        ("phase".into(), game.phase.to_json(&names)),
        (
            "half".into(),
            Json::Whole(if game.turn.is_half2 { 2 } else { 1 }),
        ),
        ("turn".into(), game.turn.number.to_json(&names)),
        ("score".into(), game.score.to_json(&names)),
    ]))
}

pub(super) fn injuries(game: &Match) -> Json {
    let names = game.names();
    let final_injuries = game
        .players
        .iter()
        .map(|p| (p.card.key.to_string(), p.injuries.to_json(&names)))
        .collect();
    Json::Record(final_injuries)
}
