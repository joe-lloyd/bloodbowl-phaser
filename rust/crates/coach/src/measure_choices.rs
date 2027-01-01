use domain::{
    inducements::bribes::BRIBE_DECISION,
    operations::referee_call::ARGUE_DECISION,
    state::{
        inducements::{Inducement, Measure},
        player::Player,
        questions::ReactionQuestion,
    },
};

use crate::{
    activation_context::Context,
    activations::{Activation, Intent},
    board::{FieldPlayer, standing},
    foul_activations::{FoulAtArgs, spotted_chance, spotted_price},
    healing_choices::healing_reaction,
    player_worth::{Hold, Use, hold_worth, later_uses, match_turns_left},
    wizard_choices::down_worth,
};

const ESPIONAGE_REROLLS: f64 = 2.0;

fn foul_target<'b>(
    c: &'b Context,
    fouler: &FieldPlayer,
    planned: Option<&Activation>,
) -> Option<&'b Player> {
    if let Some(Intent::Foul { target, .. }) = planned.map(|planned| &planned.intent) {
        return c.board.game.find(target.id);
    }
    let near = c
        .board
        .theirs()
        .iter()
        .find(|rival| !standing(rival) && rival.at.is_beside(fouler.at));
    near.map(|rival| &**rival)
}

fn grudge_match(
    c: &Context,
    pending: &ReactionQuestion,
    planned: Option<&Activation>,
) -> Option<bool> {
    let fouler = c
        .board
        .ours()
        .iter()
        .find(|player| player.id == pending.player)?;
    let target = foul_target(c, fouler, planned)?;
    let now = spotted_chance(
        c,
        FoulAtArgs {
            fouler,
            target,
            at: fouler.at,
        },
    ) * spotted_price(c, fouler);
    let later = later_uses(c.valuer(), fouler, |mate| Use {
        worth: spotted_price(c, mate),
        rate: c.w.send_off_rate,
    });
    let turns = f64::from(match_turns_left(&c.board));
    Some(
        now >= hold_worth(Hold {
            now,
            later: &later,
            turns,
            held: 1,
        }),
    )
}

fn covered(turns: f64, held: i32) -> f64 {
    ESPIONAGE_REROLLS.min((turns - f64::from(held)).max(0.0))
}

fn espionage(c: &Context) -> bool {
    let Context { board, w, .. } = c;
    let half = f64::from(board.game.format.rules.turns_per_half);
    let bought = board
        .game
        .find_team(board.us)
        .map_or(0, |team| team.card.rerolls);
    let mates = i32::try_from(board.ours().len())
        .unwrap_or(i32::MAX)
        .saturating_sub(1)
        .max(0);
    let reroll =
        w.turnover_rate * (w.turnover_base + (w.turnover_per_player * f64::from(mates)) / 2.0);
    let now = covered(f64::from(board.turns_left), board.rerolls) * reroll;
    let next = [Use {
        worth: covered(half / 2.0, bought) * reroll,
        rate: w.turnover_rate,
    }];
    let later: &[Use] = if board.half2 { &[] } else { &next };
    now >= hold_worth(Hold {
        now,
        later,
        turns: half,
        held: 1,
    })
}

fn banana_skin(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let mover = c
        .board
        .theirs()
        .iter()
        .find(|rival| rival.id == pending.player)?;
    let w = &c.w;
    let now = down_worth(c, mover);
    let later = [Use {
        worth: w.carrier_knockdown + w.stop_score * w.touchdown,
        rate: w.carrier_threat_rate,
    }];
    let turns = f64::from(match_turns_left(&c.board));
    Some(
        now >= hold_worth(Hold {
            now,
            later: &later,
            turns,
            held: 1,
        }),
    )
}

#[must_use]
pub fn one_off_reaction(
    c: &Context,
    pending: &ReactionQuestion,
    planned: Option<&Activation>,
) -> Option<bool> {
    let is_for = |word: &str| pending.skill == word;
    if is_for(Inducement::Sawbones.word()) || is_for(BRIBE_DECISION) {
        return healing_reaction(c, pending);
    }
    if is_for(ARGUE_DECISION) {
        return Some(true);
    }
    if is_for(Measure::GrudgeMatch.word()) {
        return grudge_match(c, pending, planned);
    }
    if is_for(Measure::SportsEspionage.word()) {
        return Some(espionage(c));
    }
    if is_for(Measure::DiscardedBananaSkin.word()) {
        banana_skin(c, pending)
    } else {
        None
    }
}
