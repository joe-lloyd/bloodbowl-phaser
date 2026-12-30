use alloc::vec::Vec;

use crate::{
    controllers::pass_controller::{
        AttemptInterceptionArgs, CheckInterceptionsArgs, InterceptionAttempt, attempt_interception,
        check_interceptions,
    },
    events::{Event, InterceptionAttempted, InterceptionFailed, SkillTriggered},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    kickoff::ball_conditions::lost_ball_handling,
    operations::{
        interception_choice::{InterceptionCandidate, choose_interceptor},
        pass_flight::PassFlight,
    },
    rules::roll_preview::{InterceptModifiersArgs, intercept_modifiers},
    skill::Skill,
    state::player::Player,
};

pub struct Interference<'a> {
    pub flight: &'a mut PassFlight,
    pub cloud_burster: bool,
}

#[derive(Clone)]
struct Group {
    team: TeamId,
    nearest: i32,
    entries: Vec<InterceptionAttempt>,
}

fn settle(m: &mut Match, tied: Vec<Group>) -> Flow<Vec<Group>> {
    if tied.len() < 2 {
        return Ok(tied);
    }
    let mut rolled = Vec::new();
    for group in tied {
        rolled.push((m.roll_d6("Interception roll-off", Some(group.team))?, group));
    }
    let mut settled = Vec::new();
    for roll in (1..=6).rev() {
        let same = rolled
            .iter()
            .filter(|(own, _)| *own == roll)
            .map(|(_, group)| group.clone())
            .collect();
        settled.extend(settle(m, same)?);
    }
    Ok(settled)
}

fn interference_order(m: &mut Match, groups: &[Group]) -> Flow<Vec<Group>> {
    let mut distances: Vec<i32> = groups.iter().map(|group| group.nearest).collect();
    distances.sort_unstable();
    distances.dedup();
    let mut order = Vec::new();
    for distance in distances {
        let tied = groups
            .iter()
            .filter(|group| group.nearest == distance)
            .cloned()
            .collect();
        order.extend(settle(m, tied)?);
    }
    Ok(order)
}

fn eligible_interceptors(
    m: &Match,
    passer: &Player,
    interference: &Interference,
) -> Vec<InterceptionAttempt> {
    let Some(from) = passer.at else {
        return Vec::new();
    };
    let opponents: Vec<&Player> = m
        .opponents_of(passer.team)
        .filter(|rival| !interference.cloud_burster || rival.has(Skill::VeryLongLegs))
        .collect();
    let PassFlight {
        to: target,
        accurate: is_accurate,
        ..
    } = *interference.flight;
    check_interceptions(&CheckInterceptionsArgs {
        from,
        target,
        opponents: &opponents,
        is_accurate,
    })
}

fn group_by_team(m: &Match, passer: &Player, eligible: &[InterceptionAttempt]) -> Vec<Group> {
    let mut groups: Vec<Group> = Vec::new();
    for &attempt in eligible {
        let Some((team, at)) = m
            .find(attempt.player)
            .and_then(|rival| Some((rival.team, rival.at?)))
        else {
            continue;
        };
        let nearest = passer.at.map_or(i32::MAX, |from| from.distance(at));
        match groups.iter_mut().find(|group| group.team == team) {
            Some(group) => {
                group.nearest = group.nearest.min(nearest);
                group.entries.push(attempt);
            }
            None => groups.push(Group {
                team,
                nearest,
                entries: Vec::from([attempt]),
            }),
        }
    }
    groups
}

fn candidate_of(m: &mut Match, attempt: InterceptionAttempt) -> Flow<InterceptionCandidate> {
    let interceptor = m.player(attempt.player)?;
    let passing_team: Vec<&Player> = m.opponents_of(interceptor.team).collect();
    let modifiers = intercept_modifiers(&InterceptModifiersArgs {
        interceptor,
        corridor_modifier: attempt.modifier,
        passing_team: &passing_team,
        weather: m.weather,
    });
    let lost_ball = lost_ball_handling(m);
    let candidate = InterceptionCandidate {
        player: attempt.player,
        name: interceptor.name().into(),
        base: modifiers.base + lost_ball,
        marking: modifiers.marking,
        modifier: modifiers.total
            + lost_ball
            + souvenir_modifier(m, attempt.player, SouvenirRoll::Intercept),
    };
    if interceptor.has(Skill::VeryLongLegs) {
        let effect = "Very Long Legs: +2 to the interception (ignores Cloud Burster)";
        m.emit(Event::SkillTriggered(SkillTriggered::of(
            attempt.player,
            Skill::VeryLongLegs,
            effect,
        )))?;
    }
    Ok(candidate)
}

fn attempt(
    m: &mut Match,
    flight: &mut PassFlight,
    entries: &[InterceptionAttempt],
) -> Flow<Option<PlayerId>> {
    let passer = flight.player;
    let mut candidates = Vec::with_capacity(entries.len());
    for &entry in entries {
        candidates.push(candidate_of(m, entry)?);
    }
    let Some(chosen) = choose_interceptor(m, passer, &candidates)? else {
        return Ok(None);
    };
    let interceptor = chosen.player;
    let Some(at) = m.player(interceptor)?.at else {
        return Ok(None);
    };
    flight.approach(m, at)?;
    m.emit(Event::InterceptionAttempted(InterceptionAttempted {
        passer,
        interceptor,
        modifier: chosen.modifier,
    }))?;
    let args = AttemptInterceptionArgs {
        player: interceptor,
        base_modifier: chosen.base + souvenir_modifier(m, interceptor, SouvenirRoll::Intercept),
        marking_opponents: chosen.marking,
    };
    let outcome = attempt_interception(m, args)?;
    if outcome.success {
        return Ok(Some(interceptor));
    }
    m.emit(Event::InterceptionFailed(InterceptionFailed {
        passer,
        interceptor,
        roll: outcome.roll,
    }))?;
    Ok(None)
}

pub fn resolve_interception(m: &mut Match, interference: Interference) -> Flow<Option<PlayerId>> {
    let passer = m.player(interference.flight.player)?;
    let eligible = eligible_interceptors(m, passer, &interference);
    let groups = group_by_team(m, passer, &eligible);
    let Interference { flight, .. } = interference;
    for group in interference_order(m, &groups)? {
        let interceptor = attempt(m, flight, &group.entries)?;
        if interceptor.is_some() {
            return Ok(interceptor);
        }
    }
    Ok(None)
}
