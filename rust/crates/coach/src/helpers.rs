use alloc::vec::Vec;

use domain::{
    ids::TeamId,
    skill::Skill,
    skills::skill_in_effect::has_skill_in_effect,
    state::{player::Player, words::ConditionKind},
};

use crate::field_player::FieldPlayer;

#[derive(Clone, Copy)]
struct Mate {
    team: TeamId,
    near: u64,
}

pub struct Helpers {
    mates: Vec<Mate>,
    zones: u64,
    lenders: u64,
    guards: u64,
    defensive: u64,
}

pub(crate) fn bit(place: usize) -> u64 {
    u32::try_from(place)
        .ok()
        .and_then(|place| 1_u64.checked_shl(place))
        .unwrap_or(0)
}

fn held_by(players: &[FieldPlayer], does_hold: impl Fn(&Player) -> bool) -> u64 {
    players
        .iter()
        .enumerate()
        .filter(|(_, player)| does_hold(player))
        .fold(0, |held, (place, _)| held | bit(place))
}

pub(crate) struct Places(pub(crate) u64);

impl Iterator for Places {
    type Item = usize;

    fn next(&mut self) -> Option<usize> {
        if self.0 == 0 {
            return None;
        }
        let place = usize::try_from(self.0.trailing_zeros()).ok();
        self.0 &= self.0.wrapping_sub(1);
        place
    }
}

#[derive(Clone, Copy)]
pub struct Aided {
    pub team: TeamId,
    pub subject: u64,
    pub opponent: u64,
    pub near_opponent: u64,
    pub active_team: TeamId,
}

impl Helpers {
    #[must_use]
    pub fn of(everyone: &[FieldPlayer]) -> Self {
        let near = |here: &FieldPlayer| {
            everyone
                .iter()
                .enumerate()
                .filter(|(_, other)| other.at.is_beside(here.at))
                .fold(0, |near, (place, _)| near | bit(place))
        };
        Self {
            mates: everyone
                .iter()
                .map(|player| Mate {
                    team: player.team,
                    near: near(player),
                })
                .collect(),
            zones: held_by(everyone, Player::has_tackle_zone),
            lenders: held_by(everyone, |player| {
                player.has_tackle_zone() && !player.has_condition(ConditionKind::EyeGouged)
            }),
            guards: held_by(everyone, |player| has_skill_in_effect(player, Skill::Guard)),
            defensive: held_by(everyone, |player| {
                has_skill_in_effect(player, Skill::Defensive)
            }),
        }
    }

    fn of_team(&self, team: TeamId) -> u64 {
        self.mates
            .iter()
            .enumerate()
            .filter(|(_, mate)| mate.team == team)
            .fold(0, |held, (place, _)| held | bit(place))
    }

    #[must_use]
    pub fn count(&self, aided: Aided) -> i32 {
        let own = self.of_team(aided.team);
        let rivals = self.zones & !own & !aided.opponent;
        let near = aided.near_opponent & own & self.lenders & !aided.subject;
        if near == 0 {
            return 0;
        }
        let stoppers = self.defensive & !self.of_team(aided.active_team);
        let does_lend = |place: &usize| {
            let markers = self.mates.get(*place).map_or(0, |mate| mate.near & rivals);
            markers == 0 || (self.guards & bit(*place) != 0 && markers & stoppers == 0)
        };
        Places(near).filter(does_lend).map(|_| 1).sum()
    }
}
