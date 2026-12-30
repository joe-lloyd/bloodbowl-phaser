use alloc::{format, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        drink_potion::drink_potion,
        inventory::{inducement_count, inducement_uses_left, spend_inducement},
        match_inducements::{ask_choice, choice_question, is_frog},
        potion_shared::log_potion,
        potion_tables::Potion,
        souvenirs::{assign_souvenir, roll_souvenirs, unassigned_souvenirs},
        variant_state::get_variant_inducements,
    },
    skill::Skill,
    state::{
        inducements::Inducement,
        player::Player,
        questions::{ChoiceKind, InducementQuestion},
        words::Status,
    },
};

const STREET_PATIENTS: [Status; 3] = [Status::Injured, Status::Ko, Status::Reserve];

fn is_dosed(m: &Match, player: PlayerId) -> bool {
    let variant = m
        .match_inducements
        .as_ref()
        .and_then(|held| held.variant.as_ref());
    variant.is_some_and(|variant| variant.dosed.contains(&player))
}

fn may_drink(m: &Match, player: &Player, potion: Potion) -> bool {
    if player.is_star() || is_frog(m, player.id) {
        return false;
    }
    match potion {
        Potion::Magic => {
            STREET_PATIENTS.contains(&player.status) && !player.has(Skill::Regeneration)
        }
        Potion::Lesser | Potion::Superior => {
            matches!(player.status, Status::Ko | Status::Reserve) && !is_dosed(m, player.id)
        }
    }
}

fn potion_patients(m: &Match, team: TeamId, potion: Potion) -> Vec<PlayerId> {
    let mut patients: Vec<&Player> = m
        .squad(team)
        .filter(|player| may_drink(m, player, potion))
        .collect();
    patients.sort_by_key(|player| STREET_PATIENTS.iter().position(|&status| player.is(status)));
    patients.into_iter().map(|player| player.id).collect()
}

pub(crate) fn choose_player_for(
    m: &mut Match,
    question: InducementQuestion,
) -> Flow<Option<PlayerId>> {
    let options = question.players.clone();
    let answer = ask_choice(
        m,
        InducementQuestion {
            optional: true,
            ..question
        },
    )?;
    Ok(answer.player.filter(|player| options.contains(player)))
}

fn offer_potions(m: &mut Match, team: TeamId, potion: Potion) -> Flow {
    let mut drank: Vec<PlayerId> = Vec::new();
    while inducement_uses_left(m, team, potion.inducement()) > 0 {
        let mut options = potion_patients(m, team, potion);
        options.retain(|player| !drank.contains(player));
        if options.is_empty() {
            return Ok(());
        }
        let Some(player) = choose_player_for(m, choice_question(potion.choice(), team, options))?
        else {
            let text = format!(
                "{} keeps its {} for later",
                m.team(team)?.name(),
                potion.inducement()
            );
            return log_potion(m, text);
        };
        if !spend_inducement(m, team, potion.inducement())? {
            return Ok(());
        }
        drank.push(player);
        if potion != Potion::Magic {
            get_variant_inducements(m).dosed.push(player);
        }
        drink_potion(m, player, potion)?;
    }
    Ok(())
}

fn offer_souvenirs(m: &mut Match, team: TeamId) -> Flow {
    for held in unassigned_souvenirs(m, team) {
        let ready = m
            .squad(team)
            .filter(|player| player.is(Status::Reserve) && !player.is_star());
        let options: Vec<PlayerId> = ready.map(|player| player.id).collect();
        if options.is_empty() {
            return Ok(());
        }
        let question = InducementQuestion {
            item: Some(held.souvenir.word().into()),
            ..choice_question(ChoiceKind::Souvenir, team, options)
        };
        let Some(player) = choose_player_for(m, question)? else {
            return Ok(());
        };
        assign_souvenir(m, &held, player)?;
        let text = format!(
            "Souvenir: {} carries the {}",
            m.player(player)?.name(),
            held.souvenir
        );
        log_potion(m, text)?;
    }
    Ok(())
}

#[must_use]
pub fn holds_drive_inducements(m: &Match) -> bool {
    m.team_ids().any(|team| {
        Potion::ALL
            .iter()
            .any(|potion| inducement_uses_left(m, team, potion.inducement()) > 0)
            || inducement_count(m, team, Inducement::Souvenir) > 0
    })
}

pub fn pre_drive_inducements(m: &mut Match) -> Flow {
    for held in roll_souvenirs(m)? {
        let text = format!(
            "Souvenir Shop: {} buys {}",
            m.team(held.team)?.name(),
            held.souvenir
        );
        log_potion(m, text)?;
    }
    for team in m.team_ids() {
        for potion in Potion::ALL {
            offer_potions(m, team, potion)?;
            m.let_caller_finish()?;
        }
        offer_souvenirs(m, team)?;
    }
    Ok(())
}
