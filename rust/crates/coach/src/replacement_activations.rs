use alloc::{format, string::String, vec::Vec};

use domain::{
    commands::{Command, SpecialAction},
    ids::PlayerId,
    rules::block_replacements::{block_replacement_label, block_replacement_skill},
    square::Square,
    state::{
        player::Player,
        words::{Action, BlockReplacement, Stat},
    },
    variants::Format,
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::Context,
    block_activations::{beside, blitz_reach, sure_tier, target_value_with},
    board::{Board, FieldPlayer, neighbours, standing},
    chance::d6,
    chomp_pin::pin_worth,
    injuries::armour_hit,
    moved_to::moved_to,
    routes::Route,
};

#[derive(Clone, Copy)]
struct Odds {
    down: f64,
    casualty: f64,
    self_down: f64,
}

#[derive(Clone, Copy)]
struct Worth {
    gain: f64,
    self_down: f64,
}

const ROLLS_ONE: f64 = 1.0 - d6(2);
const AIMED: f64 = 1.0 - ROLLS_ONE;
const CHAINSAW_STRENGTH: i32 = 3;
const HARD_TO_BURN: i32 = 5;

fn aimed_odds(format: &Format, target: &Player, strength: i32) -> Odds {
    let struck = armour_hit(format, target, strength);
    Odds {
        down: AIMED * struck.breaks,
        casualty: AIMED * struck.casualty,
        self_down: ROLLS_ONE,
    }
}

fn fire_odds(format: &Format, target: &Player) -> Odds {
    let engulfed = d6(6);
    let prone = d6(if target.stats.get(Stat::St) >= HARD_TO_BURN {
        5
    } else {
        4
    }) - engulfed;
    Odds {
        down: prone + engulfed,
        casualty: engulfed * armour_hit(format, target, 0).casualty,
        self_down: ROLLS_ONE,
    }
}

fn odds_of(
    format: &Format,
    replacement: BlockReplacement,
    (attacker, target): (&Player, &Player),
) -> Option<Odds> {
    match replacement {
        BlockReplacement::Vomit => {
            let self_down = ROLLS_ONE * armour_hit(format, attacker, 0).breaks;
            Some(Odds {
                self_down,
                ..aimed_odds(format, target, 0)
            })
        }
        BlockReplacement::Stab => {
            let struck = armour_hit(format, target, 0);
            Some(Odds {
                down: struck.breaks,
                casualty: struck.casualty,
                self_down: 0.0,
            })
        }
        BlockReplacement::Chainsaw => Some(aimed_odds(format, target, CHAINSAW_STRENGTH)),
        BlockReplacement::BreatheFire => Some(fire_odds(format, target)),
        BlockReplacement::Chomp => None,
    }
}

#[must_use]
pub fn replacement_down(
    format: &Format,
    replacement: BlockReplacement,
    (attacker, target): (&Player, &Player),
) -> f64 {
    odds_of(format, replacement, (attacker, target)).map_or(0.0, |odds| odds.down)
}

#[derive(Clone, Copy)]
struct Strike<'b> {
    player: &'b FieldPlayer,
    target: &'b FieldPlayer,
    replacement: BlockReplacement,
}

impl Strike<'_> {
    fn worth_from(&self, c: &Context, from: Square) -> Worth {
        let Self {
            player,
            target,
            replacement,
        } = *self;
        let Some(odds) = odds_of(&c.board.game.format, replacement, (player, target)) else {
            let chomper = if from == player.at {
                player.clone()
            } else {
                moved_to(&c.board, player, from)
            };
            return Worth {
                gain: pin_worth(c, &chomper, target),
                self_down: 0.0,
            };
        };
        let down = target_value_with(c, 0.0, (player, target));
        Worth {
            gain: odds.down * down + odds.casualty * c.casualty,
            self_down: odds.self_down,
        }
    }

    fn strike(&self, c: &Context) -> Option<Activation> {
        let Worth { gain, self_down } = self.worth_from(c, self.player.at);
        let value = gain - self_down * (c.turnover + c.w.own_down);
        (value > 0.0).then(|| Activation {
            player: self.player.clone(),
            action: direct_action(self.replacement),
            intent: self.intent(None),
            tier: sure_tier(c, 1.0 - self_down),
            value,
            own: None,
            rolls: Vec::new(),
        })
    }

    fn intent(&self, route: Option<Route>) -> Intent {
        Intent::Replacement {
            replacement: self.replacement,
            target: self.target.clone(),
            route,
        }
    }

    fn blitz_from(&self, c: &Context, route: Option<&Route>) -> Priced {
        let from = route.map_or(self.player.at, |route| route.to);
        let Worth { gain, self_down } = self.worth_from(c, from);
        let reach = blitz_reach(&c.board, self.player, route);
        let keeps = reach * (1.0 - self_down);
        let stopped = route.map_or(0.0, Route::stopped);
        Priced {
            value: reach * gain - (1.0 - keeps - stopped) * (c.turnover + c.w.own_down),
            keeps,
        }
    }

    fn best_blitz(&self, c: &Context, declared: Option<BlockReplacement>) -> Option<Activation> {
        let routes = c.routes(self.player);
        let is_here = declared.is_some() && self.player.at.is_beside(self.target.at);
        let beside = neighbours(&c.board.game.format, self.target.at)
            .filter_map(|at| routes.get(at))
            .map(Some);
        let mut best: Option<(Priced, Option<&Route>)> = None;
        for route in is_here.then_some(None).into_iter().chain(beside) {
            let priced = self.blitz_from(c, route);
            if best
                .as_ref()
                .is_none_or(|(best, _)| priced.value > best.value)
            {
                best = Some((priced, route));
            }
        }
        let (Priced { value, keeps }, route) = best.filter(|(best, _)| best.value > 0.0)?;
        Some(Activation {
            player: self.player.clone(),
            action: Action::Blitz,
            intent: self.intent(route.cloned()),
            tier: if keeps >= c.w.sure_block {
                Tier::Blitz
            } else {
                Tier::Risky
            },
            value,
            own: None,
            rolls: route.map_or_default(Route::rolls),
        })
    }
}

struct Priced {
    value: f64,
    keeps: f64,
}

const fn direct_action(replacement: BlockReplacement) -> Action {
    match replacement {
        BlockReplacement::Stab => Action::Stab,
        BlockReplacement::Chainsaw => Action::Chainsaw,
        BlockReplacement::BreatheFire => Action::BreatheFire,
        BlockReplacement::Chomp => Action::Chomp,
        BlockReplacement::Vomit => Action::Vomit,
    }
}

#[must_use]
pub fn direct_replacement(action: Action) -> Option<BlockReplacement> {
    BlockReplacement::ALL
        .iter()
        .copied()
        .find(|replacement| direct_action(*replacement) == action)
}

fn does_hold(player: &Player, replacement: BlockReplacement) -> bool {
    player.has(block_replacement_skill(replacement))
}

#[must_use]
pub fn direct_activations(
    c: &Context,
    player: &FieldPlayer,
    replacement: BlockReplacement,
) -> Vec<Activation> {
    if !standing(player) || !does_hold(player, replacement) {
        return Vec::new();
    }
    beside(c.board.theirs(), player)
        .filter_map(|target| {
            Strike {
                player,
                target,
                replacement,
            }
            .strike(c)
        })
        .collect()
}

#[must_use]
pub fn replacement_blitzes(
    c: &Context,
    player: &FieldPlayer,
    only: Option<BlockReplacement>,
) -> Vec<Activation> {
    if !c.skill_plans {
        return Vec::new();
    }
    let is_held = |replacement: &&BlockReplacement| {
        only.is_none_or(|only| only == **replacement) && does_hold(player, **replacement)
    };
    let held: Vec<&BlockReplacement> = BlockReplacement::ALL.iter().filter(is_held).collect();
    if held.is_empty() {
        return Vec::new();
    }
    let targets = c.board.theirs().iter().filter(|target| standing(target));
    let strikes = targets.flat_map(|target| {
        held.iter().map(move |replacement| Strike {
            player,
            target,
            replacement: **replacement,
        })
    });
    strikes
        .filter_map(|strike| strike.best_blitz(c, only))
        .collect()
}

#[must_use]
pub fn pending_replacement(board: &Board, player: PlayerId) -> Option<BlockReplacement> {
    let active = board
        .game
        .active
        .as_ref()
        .filter(|active| active.player == player)?;
    if active.block_replacement_used == Some(true) {
        None
    } else {
        active.block_replacement
    }
}

#[must_use]
pub const fn declared_replacement(plan: &Activation) -> Option<BlockReplacement> {
    match (&plan.intent, plan.action) {
        (Intent::Replacement { replacement, .. }, Action::Blitz) => Some(*replacement),
        _ => None,
    }
}

#[must_use]
pub fn replacement_note(plan: &Activation) -> String {
    let Intent::Replacement { replacement, .. } = plan.intent else {
        return String::new();
    };
    let label = block_replacement_label(replacement);
    if plan.action == Action::Blitz {
        format!("blitzes with {label}")
    } else {
        format!("uses {label}")
    }
}

const fn special_replacement(action: SpecialAction) -> Option<BlockReplacement> {
    match action {
        SpecialAction::Chainsaw => Some(BlockReplacement::Chainsaw),
        SpecialAction::BreatheFire => Some(BlockReplacement::BreatheFire),
        SpecialAction::Chomp => Some(BlockReplacement::Chomp),
        SpecialAction::Vomit => Some(BlockReplacement::Vomit),
        SpecialAction::Gaze => None,
    }
}

#[must_use]
pub fn is_replacement_step(command: &Command, player: PlayerId, intent: &Intent) -> bool {
    let Intent::Replacement {
        replacement,
        target,
        ..
    } = intent
    else {
        return false;
    };
    let wanted = (Some(*replacement), player, target.id);
    if let Command::Stab(stab) = command {
        return (Some(BlockReplacement::Stab), stab.attacker, stab.defender) == wanted;
    }
    if let Command::SpecialAction(special) = command {
        return (
            special_replacement(special.action),
            special.attacker,
            special.defender,
        ) == wanted;
    }
    false
}
