use alloc::{format, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::PlayerId,
    inducements::{
        match_inducements::{PickRoll, pick_random},
        potion_shared::{grant_skills, grant_stats, kill_player, log_potion, return_to_play},
        potion_tables::{Extra, Potion, PotionBoost, PotionOutcome, potion_outcome},
        variant_state::add_potion_effect,
    },
    operations::{
        casualty_operation::{Casualty, CasualtyOutcome, casualty},
        injury_verdict::roll_casualty,
    },
    progression::skill_table::skill_roll_table,
    rules::injury_rules::player_injury_table,
    skill::Skill,
};

fn random_mutation(m: &mut Match, player: PlayerId) -> Flow<Option<Skill>> {
    let drinker = m.player(player)?;
    let table = skill_roll_table("Mutation").iter().copied();
    let options: Vec<Skill> = table.filter(|&skill| !drinker.has(skill)).collect();
    let (label, team) = (format!("Mutation ({})", drinker.name()), drinker.team);
    pick_random(
        m,
        &options,
        PickRoll {
            label: &label,
            team,
        },
    )
}

fn apply_boost(m: &mut Match, player: PlayerId, boost: PotionBoost) -> Flow {
    return_to_play(m, player)?;
    let mutation = if boost.extra == Extra::Mutation {
        random_mutation(m, player)?
    } else {
        None
    };
    grant_skills(m, player, boost.skills)?;
    grant_skills(m, player, mutation.as_slice())?;
    grant_stats(m, player, boost.stats)?;
    match boost.extra {
        Extra::Effect(effect) => add_potion_effect(m, player, effect),
        Extra::Mutation | Extra::None => Ok(()),
    }
}

fn pour(m: &mut Match, player: PlayerId, potion: Potion) -> Flow<PotionOutcome> {
    let drinker = m.player(player)?;
    let (label, team) = (
        format!("{} ({})", potion.inducement(), drinker.name()),
        drinker.team,
    );
    potion_outcome(potion, m.roll_d8(&label, Some(team))?)
}

pub fn drink_potion(m: &mut Match, player: PlayerId, potion: Potion) -> Flow {
    let mut outcome = pour(m, player, potion)?;
    if matches!(outcome, PotionOutcome::Superior(_)) {
        let text = format!("{} finds {}", m.player(player)?.name(), outcome.name());
        log_potion(m, text)?;
        outcome = pour(m, player, Potion::Superior)?;
    }
    let text = format!(
        "{}: {} drinks {}",
        potion.inducement(),
        m.player(player)?.name(),
        outcome.name()
    );
    log_potion(m, text)?;
    match outcome {
        PotionOutcome::Dies(_) => kill_player(m, player),
        PotionOutcome::Casualty(_) => {
            let table = player_injury_table(m, m.player(player)?);
            let record = roll_casualty(m, player, table)?;
            casualty(
                m,
                Casualty {
                    player,
                    outcome: CasualtyOutcome::Rolled(record),
                    caused_by: None,
                    cause: None,
                },
            )
        }
        PotionOutcome::Nothing(_) | PotionOutcome::Superior(_) => Ok(()),
        PotionOutcome::Boost(boost) => apply_boost(m, player, boost),
    }
}
