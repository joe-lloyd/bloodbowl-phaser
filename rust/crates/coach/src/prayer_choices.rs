use domain::{
    skill::{Known, Skill},
    state::{player::Player, words::Stat},
};

use crate::{
    exact::pow,
    injuries::two_d6,
    player_worth::{HALF_SAVED, Valuer, half_worth, match_turns_left, turns_worth},
    threat_targets::{handler_rating, stopper_rating},
};

#[derive(Clone, Copy, Debug)]
pub struct Gift<'p> {
    pub player: &'p Player,
    pub gain: f64,
    pub stat: Option<Stat>,
    pub skill: Option<&'p str>,
}

const COLLAPSE: f64 = 1.0 / 3.0;

const fn plain(player: &Player, gain: f64) -> Gift<'_> {
    Gift {
        player,
        gain,
        stat: None,
        skill: None,
    }
}

fn doped(player: &Player, stat: Stat) -> Player {
    let mut doped = player.clone();
    if stat == Stat::St {
        doped.stats.add(Stat::St, 1);
    } else {
        doped.stats.add(Stat::Ag, -1);
    }
    doped
}

fn rating_gain(Valuer { w, .. }: Valuer, before: &Player, after: &Player) -> f64 {
    w.scorer_out * (handler_rating(after) - handler_rating(before))
        + w.stopper_down * (stopper_rating(after) - stopper_rating(before))
}

fn drives_after(turns: i32, turns_per_half: i32) -> i32 {
    ((2 * turns + turns_per_half - 1) / turns_per_half.max(1) - 1).max(0)
}

fn dope_gain(v: Valuer, player: &Player, stat: Stat) -> f64 {
    let half = v.board.game.format.rules.turns_per_half;
    let turns = match_turns_left(v.board);
    let gain = (rating_gain(v, player, &doped(player, stat)) * f64::from(turns)) / f64::from(half);
    let stays = pow(1.0 - COLLAPSE, drives_after(turns, half));
    gain - (1.0 - stays) * HALF_SAVED * turns_worth(v, player, f64::from(turns) / 2.0)
}

fn best_gift<'p>(gifts: impl Iterator<Item = Gift<'p>>) -> Option<Gift<'p>> {
    gifts.reduce(|best, gift| if gift.gain > best.gain { gift } else { best })
}

#[must_use]
pub fn you_dope<'p>(v: Valuer, players: &[&'p Player], stats: &[Stat]) -> Option<Gift<'p>> {
    let gifts = players.iter().flat_map(|&player| {
        stats.iter().map(move |&stat| Gift {
            stat: Some(stat),
            ..plain(player, dope_gain(v, player, stat))
        })
    });
    best_gift(gifts).filter(|best| best.gain > 0.0)
}

#[must_use]
pub fn worthiest<'p>(v: Valuer, players: &[&'p Player]) -> Option<Gift<'p>> {
    best_gift(
        players
            .iter()
            .map(|player| plain(player, half_worth(v, player))),
    )
}

#[must_use]
pub fn iron_man<'p>(v: Valuer, players: &[&'p Player]) -> Option<Gift<'p>> {
    let gain = |player: &Player| {
        let armour = player.stats.get(Stat::Av);
        half_worth(v, player) * (two_d6(armour) - two_d6(armour + 1))
    };
    best_gift(players.iter().map(|player| plain(player, gain(player))))
}

#[must_use]
pub fn knuckle_dusters<'p>(players: &[&'p Player]) -> Option<Gift<'p>> {
    best_gift(
        players
            .iter()
            .map(|player| plain(player, stopper_rating(player))),
    )
}

#[must_use]
pub fn intensive_training<'p>(
    v: Valuer,
    player: &'p Player,
    skills: impl Iterator<Item = &'p str>,
) -> Option<Gift<'p>> {
    let gain = |name: &str| {
        let Some(skill) = Skill::from_word(name) else {
            return f64::NEG_INFINITY;
        };
        let mut trained = player.clone();
        trained.skills.learn(Known::plain(skill));
        rating_gain(v, player, &trained)
    };
    best_gift(skills.map(|name| Gift {
        skill: Some(name),
        ..plain(player, gain(name))
    }))
}
