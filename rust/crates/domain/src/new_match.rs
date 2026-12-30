use alloc::{format, string::String, vec::Vec};

use crate::{
    dice::Dice,
    game::{Flow, Halt, Match, Rulebook},
    json::Json,
    rules::{
        club::{Stakes, prepare_club_squad},
        league_roster::ready_team,
    },
    squads::{Squads, squads},
    state::{
        inducements::Pregame,
        turn::PlayerMatchStats,
        words::{MatchType, Phase, SubPhase, Venue},
    },
    table::Table,
    variants::Format,
    wire::{Read, record},
};

record!(NewMatch {
    teams: Vec<Json> = "teams", seed: i64 = "seed", game_type: Option<MatchType> = "gameType" as maybe,
    venue: Option<Venue> = "venue" as maybe, phase: Option<Phase> = "startingPhase" as maybe,
    sub_phase: Option<SubPhase> = "startingSubPhase" as maybe, knockout: bool = "knockout" as flag,
    pays_winnings: bool = "paysWinnings" as flag, competition: Option<bool> = "competition" as maybe,
    pregame_inducements: bool = "pregameInducements" as flag, progression: bool = "progressionEnabled" as flag,
});

fn ids_of(teams: &[Json]) -> Vec<&str> {
    teams
        .iter()
        .filter_map(|team| team.get("id"))
        .filter_map(Json::text)
        .collect()
}

pub(crate) fn refuse_wrong_seats(teams: &[Json], format: &Format) -> Read<()> {
    let (label, seats) = (format.layout.label, format.layout.frames.len());
    if teams.len() != seats {
        return Err(format!(
            "The {label} seats {seats} teams, not {}.",
            teams.len()
        ));
    }
    let ids = ids_of(teams);
    let is_repeated = |id: &&str| ids.iter().filter(|other| *other == id).count() > 1;
    if ids.iter().any(is_repeated) {
        return Err(format!(
            "Every seat needs its own team, but the ids were {}.",
            ids.join(", ")
        ));
    }
    Ok(())
}

pub(crate) fn told<T>(flow: Flow<T>) -> Read<T> {
    flow.map_err(|halt| match halt {
        Halt::Fault(reason) => reason,
        Halt::Unanswered => String::from("a new match waits for an answer"),
    })
}

fn squad_teams(options: &NewMatch, format: &Format, stakes: Stakes) -> Vec<Json> {
    if format.game_type == MatchType::Deathbowl {
        return options.teams.clone();
    }
    options
        .teams
        .iter()
        .map(|team| prepare_club_squad(team, format, stakes))
        .collect()
}

fn opening_pregame() -> Pregame {
    Pregame {
        ready: Table::default(),
        offer: None,
        buy_order: None,
        complete: None,
        resolving: None,
    }
}

pub fn new_match(options: &NewMatch, rulebook: Rulebook) -> Read<Match> {
    let format = Format::of(options.game_type, options.venue);
    refuse_wrong_seats(&options.teams, &format)?;
    let is_competition = options.competition.unwrap_or(options.pays_winnings);
    let stakes = if is_competition {
        Stakes::Competition
    } else {
        Stakes::Friendly
    };
    let Squads { teams, players, .. } =
        squads(&squad_teams(options, &format, stakes), &rulebook.library)?;
    let mut game = Match {
        is_format_named: format.game_type != MatchType::Sevens,
        phase: options.phase.unwrap_or(Phase::Setup),
        sub_phase: options.sub_phase,
        dice: Dice::new(options.seed),
        is_knockout: options.knockout,
        pays_winnings: options.pays_winnings,
        is_competition,
        pregame: options.pregame_inducements.then(opening_pregame),
        ..Match::blank(rulebook, format, (teams, players))
    };
    for team in game.team_ids() {
        told(ready_team(&mut game, team))?;
    }
    game.stats.progression = options.progression;
    game.stats.players = game
        .everyone()
        .map(|player| PlayerMatchStats::empty(player.id, player.team))
        .collect();
    Ok(game)
}
