use crate::{
    game::{Flow, Match},
    ids::PlayerId,
    state::inducements::{PotionEffect, PotionRecord, VariantInducements},
};

pub fn get_variant_inducements(m: &mut Match) -> &mut VariantInducements {
    m.match_inducements
        .get_or_insert_default()
        .variant
        .get_or_insert_default()
}

#[must_use]
pub fn has_potion_effect(m: &Match, player: PlayerId, effect: PotionEffect) -> bool {
    let variant = m
        .match_inducements
        .as_ref()
        .and_then(|held| held.variant.as_ref());
    variant.is_some_and(|variant| variant.effects.contains(&PotionRecord { player, effect }))
}

pub fn add_potion_effect(m: &mut Match, player: PlayerId, effect: PotionEffect) -> Flow {
    if !has_potion_effect(m, player, effect) {
        get_variant_inducements(m)
            .effects
            .push(PotionRecord { player, effect });
    }
    Ok(())
}

pub fn remove_potion_effect(m: &mut Match, player: PlayerId, effect: PotionEffect) -> Flow<bool> {
    if !has_potion_effect(m, player, effect) {
        return Ok(false);
    }
    let gone = PotionRecord { player, effect };
    get_variant_inducements(m)
        .effects
        .retain(|record| *record != gone);
    Ok(true)
}
