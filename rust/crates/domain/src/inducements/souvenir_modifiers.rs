use crate::{game::Match, ids::PlayerId, state::inducements::Souvenir};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SouvenirRoll {
    Rush,
    Dodge,
    PickUp,
    Catch,
    Intercept,
    Pass,
}

const fn roll_bonus(souvenir: Souvenir, roll: SouvenirRoll) -> i32 {
    match (souvenir, roll) {
        (Souvenir::SportsSandals, SouvenirRoll::Rush)
        | (Souvenir::SuntanLotion, SouvenirRoll::Dodge)
        | (
            Souvenir::StickyBun,
            SouvenirRoll::PickUp | SouvenirRoll::Catch | SouvenirRoll::Intercept,
        ) => 1,
        (Souvenir::StickyBun, SouvenirRoll::Pass) => -1,
        _ => 0,
    }
}

#[must_use]
pub fn souvenir_modifier(m: &Match, player: PlayerId, roll: SouvenirRoll) -> i32 {
    let variant = m
        .match_inducements
        .as_ref()
        .and_then(|held| held.variant.as_ref());
    variant
        .into_iter()
        .flat_map(|variant| &variant.souvenirs)
        .filter(|held| held.player == Some(player))
        .map(|held| roll_bonus(held.souvenir, roll))
        .sum()
}
