use alloc::{format, string::String, vec::Vec};

use super::match_inducements::{
    BEST_AGILITY, MOST_ARMOUR, MOST_STRENGTH, PickRoll, available_players, choice_question, choose,
    choose_player, get_match_inducements, grant_skill, grant_sports_wizard, grant_stat,
    holds_measure, pick_random, prayers, spend_measure,
};
use crate::{
    events::Event,
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        desperate_measures::roll_desperate_measures, inventory::inducement_count,
        prayers_to_nuffle::roll_prayers_to_nuffle,
    },
    kickoff::drive_effects::get_drive_effects,
    progression::skill_table::eligible_skills,
    rules::team_captain::{appoint_team_captain, captain_vacancy_candidates},
    skill::Skill,
    state::{
        inducements::{HeldMeasure, Inducement, Measure, Prayer, StatGrant},
        player::Player,
        questions::{ChoiceKind, InducementQuestion},
        words::Stat,
    },
};

fn announce(m: &mut Match, text: String) -> Flow {
    m.emit(Event::GameLog(text))
}

#[derive(Clone, Copy)]
struct Blessing {
    player: PlayerId,
    skill: Skill,
    prayer: Prayer,
}

fn grant_chosen_skill(m: &mut Match, blessing: Blessing) -> Flow {
    let Blessing {
        player,
        skill,
        prayer,
    } = blessing;
    if !grant_skill(m, player, skill)? {
        return Ok(());
    }
    let text = format!("{prayer}: {} gains {skill}", m.player(player)?.name());
    announce(m, text)
}

#[derive(Clone, Copy)]
struct Prayed {
    team: TeamId,
    prayer: Prayer,
}

fn random_available(m: &mut Match, prayed: Prayed) -> Flow<Option<PlayerId>> {
    let pool = available_players(m, prayed.team);
    pick_random(
        m,
        &pool,
        PickRoll {
            label: prayed.prayer.word(),
            team: prayed.team,
        },
    )
}

fn bless_random_player(m: &mut Match, prayed: Prayed, skill: Skill) -> Flow {
    match random_available(m, prayed)? {
        Some(player) => grant_chosen_skill(
            m,
            Blessing {
                player,
                skill,
                prayer: prayed.prayer,
            },
        ),
        None => Ok(()),
    }
}

fn iron_man(m: &mut Match, team: TeamId) -> Flow {
    let mut options = available_players(m, team);
    options.retain(|&player| {
        m.find(player)
            .is_some_and(|player| player.stats.av < MOST_ARMOUR)
    });
    if options.is_empty() {
        return Ok(());
    }
    let Some(player) = choose_player(m, choice_question(ChoiceKind::IronMan, team, options))?
    else {
        return Ok(());
    };
    grant_stat(
        m,
        StatGrant {
            player,
            stat: Stat::Av,
            delta: 1,
        },
    )?;
    let text = format!("Iron Man: {} gains +1 AV", m.player(player)?.name());
    announce(m, text)
}

fn knuckle_dusters(m: &mut Match, team: TeamId) -> Flow {
    let mut options = available_players(m, team);
    options.retain(|&player| {
        m.find(player)
            .is_some_and(|player| !player.has(Skill::MightyBlow))
    });
    if options.is_empty() {
        return Ok(());
    }
    match choose_player(
        m,
        choice_question(ChoiceKind::KnuckleDusters, team, options),
    )? {
        Some(player) => grant_chosen_skill(
            m,
            Blessing {
                player,
                skill: Skill::MightyBlow,
                prayer: Prayer::KnuckleDusters,
            },
        ),
        None => Ok(()),
    }
}

fn intensive_training(m: &mut Match, team: TeamId) -> Flow {
    let prayed = Prayed {
        team,
        prayer: Prayer::IntensiveTraining,
    };
    let Some(player) = random_available(m, prayed)? else {
        return Ok(());
    };
    let pupil = m.player(player)?;
    let skills = eligible_skills(pupil, pupil.card.primary.as_deref().unwrap_or_default());
    if skills.is_empty() {
        return Ok(());
    }
    let question = InducementQuestion {
        skills: Some(skills.iter().map(|skill| skill.word().into()).collect()),
        ..choice_question(ChoiceKind::IntensiveTraining, team, Vec::from([player]))
    };
    let answer = choose(m, question)?;
    let chosen = skills
        .into_iter()
        .find(|skill| Some(skill.word()) == answer.skill.as_deref());
    match chosen {
        Some(skill) => grant_chosen_skill(
            m,
            Blessing {
                player,
                skill,
                prayer: prayed.prayer,
            },
        ),
        None => Ok(()),
    }
}

fn apply_prayer(m: &mut Match, prayed: Prayed) -> Flow {
    let Prayed { team, prayer } = prayed;
    match prayer {
        Prayer::TreacherousTrapdoor | Prayer::MolesUnderThePitch | Prayer::UnderScrutiny => {
            let text = format!("{} prayed for {prayer}", m.team(team)?.name());
            announce(m, text)
        }
        Prayer::Stiletto => bless_random_player(m, prayed, Skill::Stab),
        Prayer::BlessingOfNuffle => bless_random_player(m, prayed, Skill::Pro),
        Prayer::IronMan => iron_man(m, team),
        Prayer::KnuckleDusters => knuckle_dusters(m, team),
        Prayer::IntensiveTraining => intensive_training(m, team),
    }
}

fn offer_hangover(m: &mut Match, team: TeamId) -> Flow {
    if !holds_measure(m, team, Measure::Hangover) {
        return Ok(());
    }
    let Some(opposition) = m.team_ids().find(|other| *other != team) else {
        return Ok(());
    };
    let options = available_players(m, opposition);
    let question = InducementQuestion {
        optional: true,
        ..choice_question(ChoiceKind::Hangover, team, options)
    };
    let Some(player) = choose_player(m, question)? else {
        return Ok(());
    };
    if !spend_measure(m, team, Measure::Hangover)? {
        return Ok(());
    }
    confine_to_reserves(m, player);
    let text = format!(
        "Hangover: {} misses the first drive",
        m.player(player)?.name()
    );
    announce(m, text)
}

pub(crate) fn confine_to_reserves(m: &mut Match, player: PlayerId) {
    if let Some(modifiers) = get_drive_effects(m).modifiers.or_default(player) {
        modifiers.confined = Some(true);
    }
}

fn roll_on_tables(m: &mut Match, team: TeamId) -> Flow {
    let bought = inducement_count(m, team, Inducement::PrayersToNuffle);
    let records = roll_prayers_to_nuffle(m, team, bought)?;
    let prayers = records.iter().map(|record| record.prayer).collect();
    if let Some(inducements) = &mut m.inducements {
        inducements.prayer_log.extend(records);
    }
    get_match_inducements(m).prayers.set(team, prayers);
    let bought = inducement_count(m, team, Inducement::DesperateMeasures);
    let measures = roll_desperate_measures(m, team, bought)?;
    let held = measures
        .iter()
        .map(|&measure| HeldMeasure {
            measure,
            used: false,
        })
        .collect();
    get_match_inducements(m).measures.set(team, held);
    for measure in measures {
        let text = format!("{} holds {measure}", m.team(team)?.name());
        announce(m, text)?;
    }
    Ok(())
}

fn read_magic_scroll(m: &mut Match, team: TeamId) -> Flow {
    if !spend_measure(m, team, Measure::MagicScroll)? {
        return Ok(());
    }
    grant_sports_wizard(m, team);
    let text = format!(
        "Magic Scroll: {} gains a Sports-Wizard",
        m.team(team)?.name()
    );
    announce(m, text)
}

pub fn resolve_pregame_inducements(m: &mut Match) -> Flow {
    if core::mem::replace(&mut get_match_inducements(m).rolled, true) {
        return Ok(());
    }
    let teams: Vec<TeamId> = m.team_ids().collect();
    teams.iter().try_for_each(|&team| roll_on_tables(m, team))?;
    let prayed: Vec<Prayed> = prayers(m)
        .flat_map(|(team, held)| held.iter().map(move |&prayer| Prayed { team, prayer }))
        .collect();
    for prayer in prayed {
        apply_prayer(m, prayer)?;
        m.let_caller_finish()?;
    }
    for &team in &teams {
        offer_hangover(m, team)?;
        m.let_caller_finish()?;
    }
    teams
        .iter()
        .try_for_each(|&team| read_magic_scroll(m, team))
}

pub fn appoint_team_captains(m: &mut Match) -> Flow {
    for team in m.team_ids() {
        let candidates: Vec<PlayerId> = captain_vacancy_candidates(m, m.team(team)?)
            .iter()
            .map(|player| player.id)
            .collect();
        if candidates.is_empty() {
            continue;
        }
        let question = InducementQuestion {
            optional: true,
            ..choice_question(ChoiceKind::TeamCaptain, team, candidates)
        };
        let Some(chosen) = choose_player(m, question)? else {
            continue;
        };
        appoint_team_captain(m, team, chosen)?;
        let text = format!(
            "{} is {}'s new Team Captain",
            m.player(chosen)?.name(),
            m.team(team)?.name()
        );
        announce(m, text)?;
    }
    Ok(())
}

fn may_grow(player: &Player) -> bool {
    player.at.is_some() && (player.stats.st < MOST_STRENGTH || player.stats.ag > BEST_AGILITY)
}

#[derive(Clone, Copy)]
struct Dope {
    team: TeamId,
    player: PlayerId,
    stat: Stat,
}

fn dope(m: &mut Match, dope: Dope) -> Flow {
    let Dope { team, player, stat } = dope;
    let stats = m.player(player)?.stats;
    let (is_capped, delta) = if stat == Stat::St {
        (stats.st >= MOST_STRENGTH, 1)
    } else {
        (stats.ag <= BEST_AGILITY, -1)
    };
    if is_capped || !spend_measure(m, team, Measure::YouDope)? {
        return Ok(());
    }
    grant_stat(
        m,
        StatGrant {
            player,
            stat,
            delta,
        },
    )?;
    get_match_inducements(m).doped.push(player);
    let text = format!("You Dope!: {} gains +1 {stat}", m.player(player)?.name());
    announce(m, text)
}

pub fn offer_you_dope(m: &mut Match) -> Flow {
    for team in m.team_ids() {
        let options: Vec<PlayerId> = m
            .squad(team)
            .filter(|player| may_grow(player))
            .map(|player| player.id)
            .collect();
        if options.is_empty() || !holds_measure(m, team, Measure::YouDope) {
            continue;
        }
        let question = InducementQuestion {
            stats: Some(Vec::from([Stat::St, Stat::Ag])),
            optional: true,
            ..choice_question(ChoiceKind::YouDope, team, options.clone())
        };
        let answer = choose(m, question)?;
        let player = answer.player.filter(|player| options.contains(player));
        if let (Some(player), Some(stat)) = (player, answer.stat) {
            dope(m, Dope { team, player, stat })?;
        }
    }
    Ok(())
}

pub fn roll_you_dope_collapse(m: &mut Match, players: &[PlayerId]) -> Flow<Vec<PlayerId>> {
    let Some(held) = &m.match_inducements else {
        return Ok(Vec::new());
    };
    let doped = held.doped.clone();
    let mut collapsed = Vec::new();
    for &id in players.iter().filter(|player| doped.contains(player)) {
        let player = m.player(id)?;
        if player.at.is_none() {
            continue;
        }
        let (reason, team) = (format!("You Dope! ({})", player.name()), player.team);
        if m.roll_d6(&reason, Some(team))? <= 2 {
            collapsed.push(id);
        }
    }
    get_match_inducements(m).no_recovery.clone_from(&collapsed);
    Ok(collapsed)
}
