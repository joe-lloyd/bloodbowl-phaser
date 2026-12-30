use alloc::{format, string::String, sync::Arc};

use crate::{
    events::Event,
    game::{Flow, Match},
    ids::PlayerId,
    rolls::{Check, Checked},
    rules::roll_targets::required_roll,
    skills::rerolls::{WithRerollOfferArgs, with_reroll_offer},
    state::questions::RollKind,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AgilityTest {
    pub player: PlayerId,
    pub test_name: &'static str,
    pub target_number: i32,
    pub modifiers: i32,
    pub reroll_kind: RollKind,
}

fn announcement(test: AgilityTest) -> String {
    let AgilityTest {
        test_name,
        target_number,
        modifiers,
        ..
    } = test;
    let needed = required_roll(target_number, modifiers);
    if modifiers == 0 {
        format!("{test_name} Test: {needed}+")
    } else {
        format!("{test_name} Test: {needed}+ ({target_number}+, {modifiers:+})")
    }
}

pub fn agility_test(m: &mut Match, test: AgilityTest) -> Flow<Checked> {
    let AgilityTest {
        player,
        test_name,
        target_number,
        modifiers,
        reroll_kind,
    } = test;
    m.emit(Event::Notification(announcement(test)))?;
    let tested = m.player(player)?;
    let (card, team) = (Arc::clone(&tested.card), tested.team);
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: test_name,
            target: target_number,
            modifier: modifiers,
            player: Some(&card.name),
            team: Some(team),
        })
    };
    with_reroll_offer(m, WithRerollOfferArgs::of(player, reroll_kind, &mut roll))
}
