pub mod activating;
pub mod ball;
pub mod blocking;
pub mod dodging;
pub mod injuring;
pub mod jumping;
pub mod keywords;
pub mod parameter;
pub mod pushing;
pub mod squig_rage_rule;
pub mod turn;

use alloc::vec::Vec;

use crate::{
    game::{Flow, Match},
    ids::PlayerId,
    skill::Skill,
    skills::skill_in_effect::skill_in_effect,
    state::player::Player,
    table::entry_of,
};

pub(crate) enum Rule<C> {
    Reads(fn(&Match, &mut C, &Player)),
    Acts(fn(&mut Match, &mut C, PlayerId) -> Flow),
}

pub(crate) struct Hook<C: 'static>(pub(crate) &'static [(Skill, Rule<C>)]);

impl<C> Hook<C> {
    fn rule(&self, skill: Skill) -> Option<&Rule<C>> {
        entry_of(self.0, &skill)
    }

    fn skills_of(&self, player: &Player) -> Vec<Skill> {
        if !self.0.iter().any(|(skill, _)| player.has(*skill)) {
            return Vec::new();
        }
        player.skills.iter().map(|known| known.skill).collect()
    }

    fn apply(&self, m: &mut Match, player: PlayerId, (skill, ctx): (Skill, &mut C)) -> Flow {
        let Some(rule) = self.rule(skill).filter(|_| {
            m.find(player)
                .is_some_and(|held| skill_in_effect(held, skill))
        }) else {
            return Ok(());
        };
        match rule {
            Rule::Reads(read) => {
                read(m, ctx, m.player(player)?);
                Ok(())
            }
            Rule::Acts(act) => act(m, ctx, player),
        }
    }

    pub(crate) fn fold(&self, m: &mut Match, participants: &[PlayerId], ctx: &mut C) -> Flow {
        for &player in participants {
            for skill in self.skills_of(m.player(player)?) {
                self.apply(m, player, (skill, ctx))?;
            }
        }
        Ok(())
    }
}
