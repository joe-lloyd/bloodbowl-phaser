use alloc::{collections::BTreeMap, vec::Vec};

use domain::{
    operations::throw_in_template::DIRS,
    rules::pitch_squares::{PushLanding, landing_at},
    square::Square,
    state::words::{Action, Stat},
    validators::block_validator::block_dice_for_strength,
};

use crate::{
    activation::{Activation, Intent},
    activation_context::Context,
    block_activations::{BlockFromArgs, block_from, hit_value, sure_tier, target_value},
    block_dice::Chooser,
    board::{FieldPlayer, carrier_of, standing},
    cells::{Key, key},
    chance::{BlockDice, RollKind, RollTarget, block_odds, chain, rerolls_for},
    injuries::casualty_chance,
    route_rules::rush_target,
    routes::{MovesLeft, moves_left},
    wrestle::{Matchup, chooser_faces},
};

const FACINGS: [usize; 4] = [0, 2, 4, 6];
const DEVIATIONS: [usize; 3] = [7, 0, 1];
const SHARE: f64 = 1.0 / 3.0;

#[derive(Clone, Copy)]
struct Lurch {
    gain: f64,
    turnover: f64,
    onward: f64,
    to: Square,
}

impl Lurch {
    const fn freely(to: Square) -> Self {
        Self {
            gain: 0.0,
            turnover: 0.0,
            onward: 1.0,
            to,
        }
    }
}

#[derive(Clone, Copy)]
struct Plan {
    value: f64,
    turnover: f64,
    facing: Option<Square>,
}

const STAY: Plan = Plan {
    value: 0.0,
    turnover: 0.0,
    facing: None,
};

#[derive(Clone, Copy)]
struct Step {
    at: Square,
    moves: MovesLeft,
}

struct Swing<'b, 'a> {
    c: &'b Context<'a>,
    fanatic: &'b FieldPlayer,
    rush: f64,
    seen: BTreeMap<(Key, i32, i32), Plan>,
}

fn direction(place: usize) -> Square {
    DIRS.get(place % DIRS.len())
        .copied()
        .unwrap_or(Square::new(0, 0))
}

impl Swing<'_, '_> {
    fn hit_opponent(&self, at: Square, target: &FieldPlayer) -> Lurch {
        let Self { c, fanatic, .. } = self;
        let odds = block_from(
            c,
            &BlockFromArgs {
                attacker: fanatic,
                target,
                from: at,
                helper: None,
                is_blitz: false,
            },
        );
        Lurch {
            gain: hit_value(c, &odds, target_value(c, fanatic, target)),
            turnover: odds.attacker_down,
            onward: 1.0 - odds.attacker_down,
            to: target.at,
        }
    }

    fn hit_team_mate(&self, at: Square, mate: &FieldPlayer) -> Lurch {
        let Self { c, fanatic, .. } = self;
        let dice = block_dice_for_strength(fanatic.stats.get(Stat::St), mate.stats.get(Stat::St))
            .dice_count;
        let odds = block_odds(&BlockDice {
            dice: usize::try_from(dice).unwrap_or(1),
            chooser: Chooser::Attacker,
            reroll: 0.0,
            faces: chooser_faces(
                &c.board,
                &Matchup {
                    attacker_at: Some(at),
                    ..Matchup::of(fanatic, mate)
                },
            ),
        });
        let is_carrier = carrier_of(&c.board).is_some_and(|carrier| carrier.id == mate.id);
        let dropped = if is_carrier { c.w.ball_loss } else { 0.0 };
        let hurt = casualty_chance(&c.board.game.format, fanatic, mate) * c.casualty + dropped;
        Lurch {
            gain: -odds.knockdown * hurt,
            turnover: odds.attacker_down,
            onward: 1.0 - odds.attacker_down,
            to: mate.at,
        }
    }

    fn push_down(&self, lying: &FieldPlayer) -> Lurch {
        let Self { c, fanatic, .. } = self;
        let hurt = casualty_chance(&c.board.game.format, fanatic, lying);
        let worth = if lying.team == c.board.us {
            -c.casualty
        } else {
            c.casualty + c.w.scorer_out * c.removal(lying).scorer
        };
        Lurch {
            gain: hurt * worth,
            ..Lurch::freely(lying.at)
        }
    }

    fn lurch_into(&self, at: Square, into: Square) -> Lurch {
        match landing_at(&self.c.board.game.format, into) {
            PushLanding::Crowd => Lurch {
                gain: 0.0,
                turnover: 1.0,
                onward: 0.0,
                to: into,
            },
            PushLanding::Wall | PushLanding::Pit => Lurch::freely(at),
            PushLanding::Pitch => self.lurch_onto(at, into),
        }
    }

    fn lurch_onto(&self, at: Square, into: Square) -> Lurch {
        let Some(there) = self
            .c
            .board
            .occupant(into)
            .filter(|there| there.id != self.fanatic.id)
        else {
            return Lurch::freely(into);
        };
        if !standing(there) {
            return self.push_down(there);
        }
        if there.team == self.c.board.us {
            self.hit_team_mate(at, there)
        } else {
            self.hit_opponent(at, there)
        }
    }

    fn after_rush(&self, lurch: Lurch) -> Lurch {
        let falls = lurch.onward * (1.0 - self.rush);
        Lurch {
            turnover: lurch.turnover + falls,
            onward: lurch.onward - falls,
            ..lurch
        }
    }

    fn facing_plan(&mut self, step: Step, facing: usize) -> Plan {
        let MovesLeft { normal, rushes } = step.moves;
        let is_rushing = normal == 0;
        let moves = MovesLeft {
            normal: if is_rushing { 0 } else { normal - 1 },
            rushes: if is_rushing { rushes - 1 } else { rushes },
        };
        let cost = self.c.turnover + self.c.w.own_down;
        let mut plan = Plan {
            value: 0.0,
            turnover: 0.0,
            facing: Some(direction(facing)),
        };
        for deviation in DEVIATIONS {
            let raw = self.lurch_into(step.at, step.at.plus(direction(facing + deviation)));
            let lurch = if is_rushing {
                self.after_rush(raw)
            } else {
                raw
            };
            let onward = if lurch.onward > 0.0 {
                self.best_plan(Step {
                    at: lurch.to,
                    moves,
                })
            } else {
                STAY
            };
            plan.value +=
                SHARE * (lurch.gain - lurch.turnover * cost + lurch.onward * onward.value);
            plan.turnover += SHARE * (lurch.turnover + lurch.onward * onward.turnover);
        }
        plan
    }

    fn best_plan(&mut self, step: Step) -> Plan {
        let MovesLeft { normal, rushes } = step.moves;
        if normal + rushes == 0 {
            return STAY;
        }
        let slot = (key(step.at), normal, rushes);
        if let Some(known) = self.seen.get(&slot) {
            return *known;
        }
        let mut best = STAY;
        for facing in FACINGS {
            let plan = self.facing_plan(step, facing);
            if plan.value > best.value {
                best = plan;
            }
        }
        self.seen.insert(slot, best);
        best
    }
}

#[must_use]
pub fn ball_and_chain_activations(c: &Context, fanatic: &FieldPlayer) -> Vec<Activation> {
    if !standing(fanatic) {
        return Vec::new();
    }
    let rolls = [RollTarget::of(
        RollKind::Rush,
        rush_target(&c.board, fanatic),
    )];
    let rush = chain(&rolls, &rerolls_for(fanatic, |_| true));
    let mut swing = Swing {
        c,
        fanatic,
        rush,
        seen: BTreeMap::new(),
    };
    let plan = swing.best_plan(Step {
        at: fanatic.at,
        moves: moves_left(&c.board, fanatic, 0),
    });
    let Some(aim) = plan.facing.filter(|_| plan.value > 0.0) else {
        return Vec::new();
    };
    Vec::from([Activation {
        player: fanatic.clone(),
        action: Action::BallAndChain,
        intent: Intent::BallAndChain { aim },
        tier: sure_tier(c, 1.0 - plan.turnover),
        value: plan.value,
        own: None,
        rolls: Vec::new(),
    }])
}
