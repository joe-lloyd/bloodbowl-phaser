use domain::{
    ids::PlayerId,
    square::Square,
    state::{questions::Spell, words::Stat},
};

use crate::{
    activation_context::Context,
    board::{FieldPlayer, carrier_of, distance, standing},
    injuries::armour_hit,
    late_plans::scores_next_turn,
    player_worth::{Hold, Use, drive_turns, hold_worth, match_turns_left},
    threat_targets::handler_rating,
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cast {
    pub worth: f64,
    pub player: Option<PlayerId>,
    pub spell: Option<Spell>,
    pub skill: Option<&'static str>,
    pub at: Option<Square>,
}

const NO_CAST: Cast = Cast {
    worth: 0.0,
    player: None,
    spell: None,
    skill: None,
    at: None,
};
const FIREBALL_HITS: f64 = 1.0 / 2.0;
const NOVICE_WORKS: f64 = 4.0 / 6.0;
const FIREBOLT: &str = "Firebolt";
const TRANSMUTATION: &str = "Transmutation";

fn zap_chance(player: &FieldPlayer) -> f64 {
    f64::from((7 - player.stats.get(Stat::St)).clamp(1, 5)) / 6.0
}

fn is_carrier(c: &Context, player: &FieldPlayer) -> bool {
    carrier_of(&c.board).is_some_and(|carrier| carrier.id == player.id)
}

fn carrier_stop(c: &Context, player: &FieldPlayer) -> f64 {
    if !is_carrier(c, player) {
        return 0.0;
    }
    c.w.carrier_knockdown + c.w.stop_score * c.w.touchdown * scores_next_turn(&c.board, player)
}

#[must_use]
pub fn down_worth(c: &Context, player: &FieldPlayer) -> f64 {
    if is_carrier(c, player) {
        return carrier_stop(c, player);
    }
    let removal = c.removal(player);
    c.w.knockdown + c.w.scorer_down * removal.scorer + c.w.stopper_down * removal.stopper
}

fn hit_worth(c: &Context, player: &FieldPlayer, armour: i32) -> f64 {
    let hurt = armour_hit(&c.board.game.format, player, armour).casualty * c.casualty;
    if player.team == c.board.us {
        let ball = if is_carrier(c, player) {
            c.w.ball_loss
        } else {
            0.0
        };
        return -hurt
            - if standing(player) {
                c.w.own_down + ball
            } else {
                0.0
            };
    }
    hurt + if standing(player) {
        down_worth(c, player)
    } else {
        0.0
    }
}

fn frog_worth(c: &Context, player: &FieldPlayer, drives: f64) -> f64 {
    let turns = f64::from(match_turns_left(&c.board).max(1));
    let share = ((drives * drive_turns(&c.board)) / turns).min(1.0);
    let removal = c.removal(player);
    carrier_stop(c, player)
        + share * (c.w.scorer_out * removal.scorer + c.w.stopper_down * removal.stopper)
}

fn fireball(c: &Context, at: Square) -> f64 {
    let near = c
        .board
        .everyone()
        .iter()
        .filter(|player| distance(player.at, at) <= 1);
    near.fold(0.0, |sum, player| {
        sum + FIREBALL_HITS * hit_worth(c, player, 1)
    })
}

fn stray(c: &Context, target: &FieldPlayer) -> f64 {
    let others = || {
        c.board
            .everyone()
            .iter()
            .filter(|player| player.id != target.id)
    };
    let gap = |player: &FieldPlayer| distance(player.at, target.at);
    let near = others().map(gap).min();
    let hit = || others().filter(|player| Some(gap(player)) == near);
    let count: i32 = hit().map(|_| 1).sum();
    hit().fold(0.0, |sum, player| sum + hit_worth(c, player, 0)) / f64::from(count.max(1))
}

fn likeliest_handler<'b>(c: &'b Context) -> Option<&'b FieldPlayer> {
    let mut rated = c
        .board
        .theirs()
        .iter()
        .map(|player| (player, handler_rating(player)));
    let first = rated.next()?;
    let (handler, _) = rated.fold(
        first,
        |best, next| if next.1 > best.1 { next } else { best },
    );
    Some(handler)
}

fn hold_for(c: &Context, best: Cast, chance: impl Fn(&FieldPlayer) -> f64) -> Option<Cast> {
    let w = &c.w;
    let likeliest = likeliest_handler(c).map_or(0.0, chance);
    let later = [Use {
        worth: likeliest * (w.carrier_knockdown + w.stop_score * w.touchdown),
        rate: w.carrier_threat_rate,
    }];
    let turns = f64::from(match_turns_left(&c.board));
    let hold = hold_worth(Hold {
        now: best.worth,
        later: &later,
        turns,
        held: 1,
    });
    (best.worth > 0.0 && best.worth >= hold).then_some(best)
}

fn best_cast(casts: impl Iterator<Item = Cast>) -> Option<Cast> {
    casts.reduce(|best, cast| if cast.worth > best.worth { cast } else { best })
}

fn targets<'b>(c: &'b Context, players: &[PlayerId]) -> impl Iterator<Item = &'b FieldPlayer> {
    c.board
        .theirs()
        .iter()
        .filter(|player| players.contains(&player.id))
}

#[must_use]
pub fn sports_wizard(c: &Context, players: &[PlayerId]) -> Option<Cast> {
    let casts = |player: &FieldPlayer| {
        let zapped = zap_chance(player) * frog_worth(c, player, 1.0);
        let zap = Cast {
            worth: zapped,
            spell: Some(Spell::Zap),
            player: Some(player.id),
            ..NO_CAST
        };
        let burnt = fireball(c, player.at);
        [
            zap,
            Cast {
                worth: burnt,
                spell: Some(Spell::Fireball),
                at: Some(player.at),
                ..NO_CAST
            },
        ]
    };
    hold_for(
        c,
        best_cast(targets(c, players).flat_map(casts))?,
        zap_chance,
    )
}

#[must_use]
pub fn novice_wizard(c: &Context, players: &[PlayerId]) -> Option<Cast> {
    let casts = |player: &FieldPlayer| {
        let struck =
            NOVICE_WORKS * hit_worth(c, player, 0) + (1.0 - NOVICE_WORKS) * stray(c, player);
        let changed = NOVICE_WORKS * frog_worth(c, player, 2.0);
        [(struck, FIREBOLT), (changed, TRANSMUTATION)].map(|(worth, skill)| Cast {
            worth,
            player: Some(player.id),
            skill: Some(skill),
            ..NO_CAST
        })
    };
    hold_for(c, best_cast(targets(c, players).flat_map(casts))?, |_| {
        NOVICE_WORKS
    })
}
