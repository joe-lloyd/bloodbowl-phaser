use alloc::{format, string::String, sync::Arc, vec::Vec};

use crate::{
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    json::Json,
    rules::league_roster::ready_team,
    skill::{Known, Skill},
    square::Square,
    state::{
        inducements::{HeldMeasure, MatchInducements, Measure},
        player::{Condition, Player},
        turn::{BallSlot, Turn},
        words::{ConditionKind, Phase, Stat, Status, SubPhase, Weather},
    },
    wire::{record, wire_words},
    words::words,
};

words!(Side { Home = "team1", Away = "team2" });

wire_words!(Side);

record!(Placement {
    index: u32 = "playerIndex", x: i32 = "x", y: i32 = "y", status: Option<Status> = "status" as maybe,
    skills: Option<Vec<Known>> = "skills" as maybe, stats: Option<Json> = "stats" as maybe,
    conditions: Option<Vec<ConditionKind>> = "conditions" as maybe, veteran: bool = "veteran" as flag,
    captain: bool = "teamCaptain" as flag, has_ball: bool = "hasBall" as flag,
});

record!(SideCounts { home: Option<i32> = "team1" as maybe, away: Option<i32> = "team2" as maybe });

record!(SideMeasures { home: Option<Vec<Measure>> = "team1" as maybe, away: Option<Vec<Measure>> = "team2" as maybe });

record!(ScenarioSetup {
    home: Vec<Placement> = "team1Placements", away: Vec<Placement> = "team2Placements",
    ball: Option<Square> = "ballPosition" as maybe, active: Side = "activeTeam", turn: Option<i32> = "turn" as maybe,
    phase: Phase = "phase", sub_phase: Option<SubPhase> = "subPhase" as maybe,
    weather: Option<Weather> = "weather" as maybe, rerolls: Option<SideCounts> = "teamRerolls" as maybe,
    measures: Option<SideMeasures> = "measures" as maybe, bribes: Option<SideCounts> = "bribes" as maybe,
});

record!(Scenario { id: String = "id", seed: Option<i64> = "seed" as maybe, setup: ScenarioSetup = "setup" });

const FIRST_TURN_SHOWN: i32 = 2;

fn grant(player: &mut Player, known: &Known) {
    if !player.has(known.skill) {
        player.skills.learn(Known {
            granted: true,
            ..known.clone()
        });
    }
}

fn clear_grants(player: &mut Player) {
    if player.skills.iter().any(|known| known.granted) {
        player.skills = player
            .skills
            .iter()
            .filter(|known| !known.granted)
            .cloned()
            .collect();
    }
    if player.card.captain {
        Arc::make_mut(&mut player.card).captain = false;
    }
}

fn whole_of(stats: &Json, stat: Stat) -> Option<i8> {
    let value = stats.get(stat.word())?.whole()?;
    i8::try_from(value).ok()
}

fn set_stats(player: &mut Player, stats: &Json) {
    for &stat in Stat::ALL {
        if let Some(value) = whole_of(stats, stat) {
            player.stats.set(stat, value);
        }
    }
}

fn place(player: &mut Player, placement: &Placement) {
    player.at = Some(Square::of(placement.x, placement.y));
    player.status = placement.status.unwrap_or(Status::Active);
    if let Some(stats) = &placement.stats {
        set_stats(player, stats);
    }
    if placement.veteran {
        Arc::make_mut(&mut player.card).veteran = true;
    }
    if placement.captain {
        Arc::make_mut(&mut player.card).captain = true;
        grant(player, &Known::plain(Skill::Pro));
    }
    let conditions = placement
        .conditions
        .iter()
        .flatten()
        .map(|&kind| Condition { kind, by: None });
    player.conditions = Some(conditions.collect()).filter(|held: &Vec<Condition>| !held.is_empty());
    for known in placement.skills.iter().flatten() {
        grant(player, known);
    }
}

fn place_all(m: &mut Match, team: TeamId, placements: &[Placement]) -> Flow {
    let squad: Vec<PlayerId> = m.squad_ids(team);
    for placement in placements {
        let place_in_squad = usize::try_from(placement.index).unwrap_or(usize::MAX);
        if let Some(&player) = squad.get(place_in_squad) {
            place(m.player_mut(player)?, placement);
        }
    }
    Ok(())
}

fn ball_square(scenario: &Scenario) -> Flow<Option<Square>> {
    let ScenarioSetup {
        home, away, ball, ..
    } = &scenario.setup;
    let carriers = home
        .iter()
        .chain(away)
        .filter(|placement| placement.has_ball);
    let mut squares: Vec<Square> = carriers
        .map(|carrier| Square::of(carrier.x, carrier.y))
        .collect();
    squares.extend(*ball);
    if squares.len() > 1 {
        return fault(format!(
            "Scenario \"{}\" puts the ball in more than one place",
            scenario.id
        ));
    }
    Ok(squares.first().copied())
}

fn hold_measures(m: &mut Match, measures: &SideMeasures) {
    let sides = [
        (TeamId::FIRST, &measures.home),
        (TeamId::SECOND, &measures.away),
    ];
    let mut held = MatchInducements {
        rolled: true,
        ..MatchInducements::default()
    };
    for (team, measures) in sides {
        let dealt = measures.iter().flatten();
        let entry = |&measure: &Measure| HeldMeasure {
            measure,
            used: measure == Measure::MagicScroll,
        };
        let entries: Vec<HeldMeasure> = dealt.map(entry).collect();
        if entries
            .iter()
            .any(|entry| entry.measure == Measure::MagicScroll)
        {
            held.sports_wizards.get_or_insert_default().push(team);
        }
        held.measures.set(team, entries);
    }
    m.match_inducements = Some(held);
}

fn set_rerolls(m: &mut Match, rerolls: &SideCounts) -> Flow {
    for (team, count) in [
        (TeamId::FIRST, rerolls.home),
        (TeamId::SECOND, rerolls.away),
    ] {
        if let Some(count) = count {
            Arc::make_mut(&mut m.team_mut(team)?.card).rerolls = count;
        }
    }
    Ok(())
}

fn clear_for_scenario(m: &mut Match) -> Flow {
    m.pair()?;
    for team in m.team_ids() {
        ready_team(m, team)?;
    }
    for player in &mut m.players {
        clear_grants(player);
    }
    Ok(())
}

fn start_turn(m: &mut Match, setup: &ScenarioSetup) {
    let active = if setup.active == Side::Home {
        TeamId::FIRST
    } else {
        TeamId::SECOND
    };
    let first = if setup.phase == Phase::Kickoff {
        0
    } else {
        FIRST_TURN_SHOWN
    };
    m.phase = setup.phase;
    m.sub_phase = setup.sub_phase;
    m.active_team = Some(active);
    m.turn = Turn {
        team: Some(active),
        number: setup.turn.unwrap_or(first),
        ..Turn::default()
    };
    m.weather = setup.weather.unwrap_or(Weather::Nice);
}

fn hold_extras(m: &mut Match, setup: &ScenarioSetup) {
    m.drive_effects.get_or_insert_default();
    if let Some(measures) = &setup.measures {
        hold_measures(m, measures);
    }
    if let Some(bribes) = &setup.bribes {
        let sides = [(TeamId::FIRST, bribes.home), (TeamId::SECOND, bribes.away)];
        m.bribes = Some(
            sides
                .into_iter()
                .map(|(team, count)| (team, count.unwrap_or(0)))
                .collect(),
        );
    }
}

pub fn apply_scenario(m: &mut Match, scenario: &Scenario) -> Flow {
    let setup = &scenario.setup;
    clear_for_scenario(m)?;
    if let Some(rerolls) = &setup.rerolls {
        set_rerolls(m, rerolls)?;
    }
    place_all(m, TeamId::FIRST, &setup.home)?;
    place_all(m, TeamId::SECOND, &setup.away)?;
    start_turn(m, setup);
    m.balls = Vec::from([BallSlot {
        at: ball_square(scenario)?,
        is_stray: false,
    }]);
    hold_extras(m, setup);
    Ok(())
}
