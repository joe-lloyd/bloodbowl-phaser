use alloc::format;

use crate::{
    events::{Event, InjuryResult},
    game::{Flow, Match},
    ids::PlayerId,
    inducements::{
        inventory::{inducement_uses_left, spend_inducement},
        match_inducements::ask_plain_reaction,
        variant_state::remove_potion_effect,
    },
    operations::injury_verdict::{CasualtyRecord, casualty_record_for, roll_casualty},
    rules::{
        injury_rules::player_injury_table,
        injury_tables::milder_grade,
        player_location::{PlayerDestination, move_player_to_box},
    },
    state::{
        inducements::{Inducement, PotionEffect},
        questions::{CasualtyGrade, ReactionQuestion},
    },
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum VariantCasualty {
    Casualty(CasualtyRecord),
    Ko,
    Reserves,
}

fn is_sawbones_accepted(m: &mut Match, player: PlayerId, first: &CasualtyRecord) -> Flow<bool> {
    let (name, team) = (m.player(player)?.card.name.clone(), m.player(player)?.team);
    if inducement_uses_left(m, team, Inducement::Sawbones) <= 0 {
        return Ok(false);
    }
    move_player_to_box(m, player, PlayerDestination::Casualty)?;
    let result = first.result;
    let prompt = format!(
        "{name} is {result}. Call the Sawbones? A 1 kills; otherwise roll again and keep the better result."
    );
    let question = ReactionQuestion {
        player,
        chooser: team,
        skill: Inducement::Sawbones.word().into(),
        prompt,
        opponent: None,
        after_push: None,
        square: None,
        scatter: None,
    };
    if ask_plain_reaction(m, question)? {
        spend_inducement(m, team, Inducement::Sawbones)
    } else {
        Ok(false)
    }
}

fn sawbones(m: &mut Match, player: PlayerId, first: CasualtyRecord) -> Flow<VariantCasualty> {
    if !is_sawbones_accepted(m, player, &first)? {
        return Ok(VariantCasualty::Casualty(first));
    }
    let (name, team) = (m.player(player)?.card.name.clone(), m.player(player)?.team);
    let roll = m.roll_d6(&format!("Sawbones ({name})"), Some(team))?;
    if roll == 1 {
        m.emit(Event::GameLog(format!(
            "Sawbones ({roll}): {name} does not survive"
        )))?;
        return Ok(VariantCasualty::Casualty(casualty_record_for(
            InjuryResult::Dead,
            None,
        )));
    }
    let table = player_injury_table(m, m.player(player)?);
    let second = roll_casualty(m, player, table)?;
    let (rolled, is_first_milder) = (
        second.grade,
        milder_grade(first.grade, second.grade) == first.grade,
    );
    let kept = if is_first_milder { first } else { second };
    m.emit(Event::GameLog(format!(
        "Sawbones: {name} rolls {rolled} and keeps {}",
        kept.grade
    )))?;
    if kept.grade == CasualtyGrade::BadlyHurt {
        Ok(VariantCasualty::Reserves)
    } else {
        Ok(VariantCasualty::Casualty(kept))
    }
}

pub fn variant_casualty(
    m: &mut Match,
    player: PlayerId,
    first: CasualtyRecord,
) -> Flow<VariantCasualty> {
    if remove_potion_effect(m, player, PotionEffect::Endurance)? {
        let text = format!(
            "Potion of Endurance: {} is only Knocked Out",
            m.player(player)?.name()
        );
        m.emit(Event::GameLog(text))?;
        return Ok(VariantCasualty::Ko);
    }
    sawbones(m, player, first)
}
