use alloc::vec::Vec;

use domain::{
    ids::PlayerId,
    skill::Skill,
    skills::reroll_arbiter::once_available,
    square::Square,
    state::{
        player::Player,
        words::{Action, Stat, Status},
    },
};

use crate::{
    activation::{Activation, Intent, Role, Tier},
    activation_context::{Context, gamble},
    block_assists::{Contact, Placed, block_strengths},
    block_strength::{BlockRoll, BlockStage, block_pools, expected_block, expected_block_with},
    board::{
        Board, BoardMove, FieldPlayer, across_gap, carrier_of, distance, neighbours, project_board,
        standing, to_goal,
    },
    board_memo::Family,
    cells::{Key, key},
    chance::{BlockDice, BlockOdds, d6, team_reroll_works},
    chomp_pin::pin_broken,
    injuries::{casualty_chance, fall_casualty_chance, knockdown_points},
    late_plans::{injury_risk_value, scores_next_turn},
    late_reach::next_turn_reach,
    pro_reroll::{BrawlerOddsArgs, DiceWorth, brawler_block_odds},
    route_rules::rush_target,
    routes::{MovesLeft, Route, Routes, moves_left},
    wrestle::{Matchup, block_faces},
};

fn our_carrier_bonus(c: &Context, carrier: &FieldPlayer, target: &FieldPlayer) -> f64 {
    let Context { board, w, .. } = c;
    let near = distance(target.at, carrier.at);
    if near == 1 {
        return w.free_carrier;
    }
    let ahead = to_goal(board, carrier.at) - to_goal(board, target.at);
    let is_in_lane = ahead > 0
        && ahead <= next_turn_reach(carrier)
        && across_gap(board, target.at, carrier.at) <= 2;
    (if near <= 2 { w.knockdown } else { 0.0 }) + (if is_in_lane { w.lane } else { 0.0 })
}

fn contact_bonus(c: &Context, target: &FieldPlayer) -> f64 {
    let Some(carrier) = carrier_of(&c.board).filter(|carrier| carrier.id != target.id) else {
        return 0.0;
    };
    if carrier.team == c.board.us {
        return our_carrier_bonus(c, carrier, target);
    }
    if distance(target.at, carrier.at) == 1 {
        c.w.cage_break
    } else {
        0.0
    }
}

#[must_use]
pub fn target_value(c: &Context, attacker: &Player, target: &FieldPlayer) -> f64 {
    target_value_with(c, c.casualty, (attacker, target))
}

#[must_use]
pub fn target_value_with(
    c: &Context,
    casualty: f64,
    (attacker, target): (&Player, &FieldPlayer),
) -> f64 {
    let format = &c.board.game.format;
    let down = down_value(
        c,
        target,
        Hurt {
            chance: casualty_chance(format, attacker, target),
            casualty,
        },
    );
    down + if c.w.point > 0.0 {
        c.w.point * knockdown_points(format, attacker, target)
    } else {
        0.0
    }
}

#[must_use]
pub fn hit_value(c: &Context, odds: &BlockOdds, down: f64) -> f64 {
    odds.knockdown * down + odds.strip * c.w.ball_loss
}

#[must_use]
pub fn struck_value(c: &Context, victim: &FieldPlayer, hurt: f64) -> f64 {
    if victim.team == c.board.us {
        let is_carrier = carrier_of(&c.board).is_some_and(|carrier| carrier.id == victim.id);
        let ball_lost = if is_carrier { c.w.ball_loss } else { 0.0 };
        let knocked = if standing(victim) { c.w.own_down } else { 0.0 };
        return -(hurt * c.casualty + ball_lost + knocked);
    }
    if standing(victim) {
        return down_value(
            c,
            victim,
            Hurt {
                chance: hurt,
                casualty: c.casualty,
            },
        ) - contact_bonus(c, victim);
    }
    hurt * (c.casualty + c.w.scorer_out * c.removal(victim).scorer)
}

#[must_use]
pub fn threat_value(c: &Context, target: &FieldPlayer) -> f64 {
    c.w.target_strength * f64::from(target.stats.st) + c.w.stopper_down * c.removal(target).stopper
}

#[derive(Clone, Copy)]
struct Hurt {
    chance: f64,
    casualty: f64,
}

fn down_value(c: &Context, target: &FieldPlayer, hurt: Hurt) -> f64 {
    let w = &c.w;
    let scorer = c.removal(target).scorer;
    let out = hurt.chance * (hurt.casualty + w.scorer_out * scorer);
    if carrier_of(&c.board).is_some_and(|carrier| carrier.id == target.id) {
        return w.carrier_knockdown
            + w.stop_score * w.touchdown * scores_next_turn(&c.board, target)
            + out;
    }
    w.knockdown + contact_bonus(c, target) + threat_value(c, target) + w.scorer_down * scorer + out
}

#[derive(Clone, Copy)]
pub struct BlockFromArgs<'b> {
    pub attacker: &'b FieldPlayer,
    pub target: &'b FieldPlayer,
    pub from: Square,
    pub helper: Option<BoardMove<'b>>,
    pub is_blitz: bool,
}

type BlockSlot = (u32, u32, Key, bool, bool, Option<(u32, Key)>);

struct KnownRolls;

impl Family for KnownRolls {
    type Key = BlockSlot;
    type Value = BlockRoll;
}

struct KnownOdds;

impl Family for KnownOdds {
    type Key = BlockSlot;
    type Value = BlockOdds;
}

fn slot_of(c: &Context, args: &BlockFromArgs) -> BlockSlot {
    let serial = |player| c.board.serial_of(player);
    let helper = args
        .helper
        .map(|BoardMove { player, at }| (serial(player), key(at)));
    (
        serial(args.attacker),
        serial(args.target),
        key(args.from),
        args.is_blitz,
        c.team_reroll,
        helper,
    )
}

fn block_dice(c: &Context, board: &Board, args: &BlockFromArgs) -> BlockRoll {
    let BlockFromArgs {
        attacker,
        target,
        from,
        is_blitz,
        ..
    } = *args;
    let strength = block_strengths(
        board,
        Contact {
            attacker: Placed {
                player: attacker,
                at: from,
            },
            defender: Placed {
                player: target,
                at: target.at,
            },
            active_team: c.board.us,
        },
    );
    let does_reroll =
        c.team_reroll && carrier_of(&c.board).is_some_and(|carrier| carrier.id == target.id);
    let matchup = Matchup {
        is_blitz,
        attacker_at: Some(from),
        ..Matchup::of(attacker, target)
    };
    BlockRoll {
        pools: block_pools(&matchup, strength, BlockStage::Declared),
        reroll: if does_reroll {
            team_reroll_works(attacker)
        } else {
            0.0
        },
        faces: block_faces(board, &matchup),
    }
}

fn block_roll(c: &Context, args: &BlockFromArgs) -> BlockRoll {
    match args.helper {
        Some(helper) => block_dice(c, &project_board(&c.board, &[helper]), args),
        None => block_dice(c, &c.board, args),
    }
}

fn brawler_odds(c: &Context, args: &BlockFromArgs, roll: &BlockRoll) -> BlockOdds {
    let gain = target_value(c, args.attacker, args.target);
    expected_block_with(roll, |dice| {
        let &BlockDice {
            dice,
            chooser,
            reroll,
            faces,
        } = dice;
        let loss = c.turnover + c.w.own_down;
        let worth = DiceWorth {
            faces,
            gain,
            strip_gain: c.w.ball_loss,
            loss,
            chooser,
        };
        brawler_block_odds(BrawlerOddsArgs {
            worth: &worth,
            dice,
            reroll,
        })
    })
}

#[must_use]
pub fn block_from(c: &Context, args: &BlockFromArgs) -> BlockOdds {
    let slot = slot_of(c, args);
    if !args.is_blitz && brawls(c, args.attacker) {
        let roll = c
            .board
            .memo
            .get_or::<KnownRolls>(slot, || block_roll(c, args));
        return brawler_odds(c, args, &roll);
    }
    c.board
        .memo
        .get_or::<KnownOdds>(slot, || expected_block(&block_roll(c, args)))
}

#[derive(Clone, Copy)]
struct HitBack<'b> {
    attacker: &'b FieldPlayer,
    target: &'b FieldPlayer,
    reach: f64,
    stopped: f64,
    attacker_down: f64,
}

fn hurt_hitting(c: &Context, hit: HitBack) -> f64 {
    let HitBack {
        attacker,
        target,
        reach,
        stopped,
        attacker_down,
    } = hit;
    let format = &c.board.game.format;
    let falls = (1.0 - reach - stopped) * fall_casualty_chance(format, attacker);
    let struck = reach * attacker_down * casualty_chance(format, target, attacker);
    (falls + struck) * injury_risk_value(c, attacker)
}

fn brawls(c: &Context, attacker: &Player) -> bool {
    attacker.has(Skill::Brawler) && once_available(c.board.game, attacker.id, Skill::Brawler)
}

fn ready_to_block(player: &Player) -> Option<f64> {
    if standing(player) {
        return Some(1.0);
    }
    (player.is(Status::Prone) && player.has(Skill::JumpUp))
        .then(|| d6(player.stats.get(Stat::Ag) - 1))
}

fn block_activation(
    c: &Context,
    ready: f64,
    (player, target): (&FieldPlayer, &FieldPlayer),
) -> Option<Activation> {
    let args = BlockFromArgs {
        attacker: player,
        target,
        from: player.at,
        helper: None,
        is_blitz: false,
    };
    let odds = block_from(c, &args);
    let back = HitBack {
        attacker: player,
        target,
        reach: 1.0,
        stopped: 0.0,
        attacker_down: odds.attacker_down,
    };
    let value = hit_value(c, &odds, target_value(c, player, target))
        - odds.attacker_down * (c.turnover + c.w.own_down)
        - (1.0 - odds.attacker_down) * pin_broken(c, player.at, target)
        - hurt_hitting(c, back);
    if value <= 0.0 {
        return None;
    }
    Some(Activation {
        player: player.clone(),
        action: Action::Block,
        intent: Intent::Block {
            target: target.clone(),
        },
        tier: sure_tier(c, 1.0 - ready * odds.attacker_down),
        value: ready * value,
        own: None,
        rolls: Vec::new(),
    })
}

#[must_use]
pub fn sure_tier(c: &Context, chance: f64) -> Tier {
    if chance >= c.w.sure_block {
        Tier::SureBlock
    } else {
        Tier::Risky
    }
}

pub(crate) fn beside<'b>(
    targets: &'b [FieldPlayer],
    player: &FieldPlayer,
) -> impl Iterator<Item = &'b FieldPlayer> {
    let at = player.at;
    targets
        .iter()
        .filter(move |target| target.at.is_beside(at) && standing(target))
}

#[must_use]
pub fn block_activations(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    block_activations_on(c, player, c.board.theirs())
}

#[must_use]
pub fn block_activations_on(
    c: &Context,
    player: &FieldPlayer,
    targets: &[FieldPlayer],
) -> Vec<Activation> {
    let Some(ready) = ready_to_block(player) else {
        return Vec::new();
    };
    beside(targets, player)
        .filter_map(|target| block_activation(c, ready, (player, target)))
        .collect()
}

fn is_cage_wall(board: &Board, target: &FieldPlayer) -> bool {
    carrier_of(board).is_some_and(|carrier| {
        carrier.team != board.us && carrier.id != target.id && distance(target.at, carrier.at) == 1
    })
}

#[derive(Clone, Copy)]
struct Legs {
    moves: MovesLeft,
    rush: f64,
}

impl Legs {
    fn of(board: &Board, player: &FieldPlayer) -> Self {
        Self {
            moves: moves_left(board, player, 0),
            rush: d6(rush_target(board, player)),
        }
    }

    const fn all(&self) -> i32 {
        self.moves.normal + self.moves.rushes
    }

    fn reach(&self, route: Option<&Route>) -> f64 {
        let steps = route.map_or(0, |route| route.squares);
        if steps >= self.all() {
            return 0.0;
        }
        let rush = if steps >= self.moves.normal {
            self.rush
        } else {
            1.0
        };
        route.map_or(1.0, Route::chance) * rush
    }
}

#[must_use]
pub fn blitz_reach(board: &Board, player: &FieldPlayer, route: Option<&Route>) -> f64 {
    Legs::of(board, player).reach(route)
}

pub struct MarkerHit<'b> {
    pub attacker: &'b FieldPlayer,
    pub target: &'b FieldPlayer,
    pub route: Option<&'b Route>,
    pub is_blitz: bool,
}

#[must_use]
pub fn hit_keeps_turn_chance(c: &Context, hit: &MarkerHit) -> f64 {
    let &MarkerHit {
        attacker,
        target,
        route,
        is_blitz,
    } = hit;
    let from = route.map_or(attacker.at, |route| route.to);
    let odds = block_from(
        c,
        &BlockFromArgs {
            attacker,
            target,
            from,
            helper: None,
            is_blitz,
        },
    );
    let reach = if is_blitz {
        blitz_reach(&c.board, attacker, route)
    } else {
        1.0
    };
    reach * (1.0 - odds.attacker_down)
}

struct Blitz<'b> {
    route: Option<&'b Route>,
    value: f64,
    chance: f64,
}

struct Charge<'b> {
    player: &'b FieldPlayer,
    legs: Legs,
    routes: &'b Routes,
}

impl<'b> Charge<'b> {
    fn squares(
        &self,
        c: &Context,
        target: &FieldPlayer,
    ) -> impl Iterator<Item = Option<&'b Route>> {
        let (routes, all) = (self.routes, self.legs.all());
        let here = target.at.is_beside(self.player.at).then_some(None);
        let beside = neighbours(&c.board.game.format, target.at);
        here.into_iter().chain(
            beside
                .filter_map(move |at| routes.get(at).filter(|route| route.squares < all))
                .map(Some),
        )
    }

    fn blitz_along(
        &self,
        c: &Context,
        (target, down): (&FieldPlayer, f64),
        route: Option<&'b Route>,
    ) -> Blitz<'b> {
        let player = self.player;
        let from = route.map_or(player.at, |route| route.to);
        let odds = block_from(
            c,
            &BlockFromArgs {
                attacker: player,
                target,
                from,
                helper: None,
                is_blitz: true,
            },
        );
        let reach = self.legs.reach(route);
        let chance = reach * (1.0 - odds.attacker_down);
        let stopped = route.map_or(0.0, Route::stopped);
        let back = HitBack {
            attacker: player,
            target,
            reach,
            stopped,
            attacker_down: odds.attacker_down,
        };
        let value = reach * hit_value(c, &odds, down)
            - (1.0 - chance - stopped) * (c.turnover + c.w.own_down)
            - chance * pin_broken(c, from, target)
            - hurt_hitting(c, back);
        Blitz {
            route,
            value,
            chance,
        }
    }

    fn best_blitz(&self, c: &Context, target: &FieldPlayer) -> Option<Blitz<'b>> {
        let mut squares = self.squares(c, target).peekable();
        squares.peek()?;
        let down = target_value(c, self.player, target);
        let mut best: Option<Blitz> = None;
        for route in squares {
            let blitz = self.blitz_along(c, (target, down), route);
            if best.as_ref().is_none_or(|best| blitz.value > best.value) {
                best = Some(blitz);
            }
        }
        best
    }

    fn blitz_on(&self, c: &Context, target: &FieldPlayer) -> Option<Activation> {
        let best = self.best_blitz(c, target).filter(|best| best.value > 0.0)?;
        let is_carrier = || carrier_of(&c.board).is_some_and(|carrier| carrier.id == target.id);
        let is_sure =
            best.chance >= c.w.sure_block || is_carrier() || is_cage_wall(&c.board, target);
        Some(Activation {
            player: self.player.clone(),
            action: Action::Blitz,
            intent: Intent::Blitz {
                target: target.clone(),
                route: best.route.cloned(),
            },
            tier: if is_sure { Tier::Blitz } else { Tier::Risky },
            value: best.value,
            own: None,
            rolls: best.route.map_or_default(Route::rolls),
        })
    }
}

#[must_use]
pub fn blitz_activations(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    blitz_activations_on(c, player, c.board.theirs())
}

#[must_use]
pub fn blitz_activations_on(
    c: &Context,
    player: &FieldPlayer,
    targets: &[FieldPlayer],
) -> Vec<Activation> {
    let legs = Legs::of(&c.board, player);
    let reach = legs.all().max(1);
    let mut near = targets
        .iter()
        .filter(|target| standing(target) && distance(player.at, target.at) <= reach)
        .peekable();
    if near.peek().is_none() {
        return Vec::new();
    }
    let charge = Charge {
        player,
        legs,
        routes: &c.routes(player),
    };
    near.filter_map(|target| charge.blitz_on(c, target))
        .collect()
}

#[must_use]
pub fn is_hit_on(plan: &Activation, target: PlayerId) -> bool {
    matches!(plan.intent, Intent::Block { .. } | Intent::Blitz { .. })
        && plan.intent.target().is_some_and(|aimed| aimed.id == target)
}

fn best_hit_on<'b>(hits: &'b [Activation], carrier: &FieldPlayer) -> Option<&'b Activation> {
    let aimed = hits.iter().filter(|hit| is_hit_on(hit, carrier.id));
    aimed.fold(None, |best: Option<&Activation>, hit| match best {
        Some(best) if hit.value <= best.value => Some(best),
        Some(_) | None => Some(hit),
    })
}

struct Thrown<'b> {
    hit: BlockFromArgs<'b>,
    before: BlockOdds,
}

struct Assist {
    route: Route,
    gain: f64,
}

fn assist_route(c: &Context, player: &FieldPlayer, thrown: &Thrown) -> Option<Assist> {
    let Thrown { hit, before } = thrown;
    let routes = c.move_routes(player);
    let down = c.w.carrier_knockdown;
    let mut best = None;
    let mut best_price = 0.0;
    for at in neighbours(&c.board.game.format, hit.target.at) {
        if c.board.marks_at(at) != 1 || at == hit.from {
            continue;
        }
        let Some(route) = routes.get(at) else {
            continue;
        };
        let odds = block_from(
            c,
            &BlockFromArgs {
                helper: Some(BoardMove { player, at }),
                ..*hit
            },
        );
        let gain = hit_value(c, &odds, down) - hit_value(c, before, down)
            + (before.attacker_down - odds.attacker_down) * c.turnover;
        let price = gamble(c, route, gain);
        if price > best_price {
            best = Some(Assist {
                route: route.clone(),
                gain,
            });
            best_price = price;
        }
    }
    best
}

fn assist_activation(
    c: &Context,
    player: &FieldPlayer,
    (thrown, worth): (&Thrown, f64),
) -> Option<Activation> {
    let Assist { route, gain } = assist_route(c, player, thrown)?;
    Some(Activation {
        player: player.clone(),
        action: Action::Move,
        tier: Tier::Assist,
        value: gamble(c, &route, worth + gain),
        own: None,
        rolls: route.rolls(),
        intent: Intent::Reposition {
            role: Role::Mark,
            route,
            partner: None,
        },
    })
}

#[must_use]
pub fn assist_activations(c: &Context, hits: &[Activation]) -> Vec<Activation> {
    let board = &c.board;
    let Some(carrier) = carrier_of(board).filter(|carrier| carrier.team != board.us) else {
        return Vec::new();
    };
    let Some(hit) = best_hit_on(hits, carrier) else {
        return Vec::new();
    };
    let attacker = &hit.player;
    let from = hit.intent.route().map_or(attacker.at, |route| route.to);
    let is_blitz = matches!(hit.intent, Intent::Blitz { .. });
    let args = BlockFromArgs {
        attacker,
        target: carrier,
        from,
        helper: None,
        is_blitz,
    };
    let thrown = Thrown {
        hit: args,
        before: block_from(c, &args),
    };
    let helpers = board.ours().iter();
    helpers
        .filter(|player| player.id != attacker.id && c.available.allows(player.id, Action::Move))
        .filter_map(|player| assist_activation(c, player, (&thrown, hit.value)))
        .collect()
}

#[must_use]
pub fn carrier_blitz_activations(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    let reach = blitz_reach(&c.board, carrier, None);
    let blitz = |marker: &FieldPlayer| {
        let args = BlockFromArgs {
            attacker: carrier,
            target: marker,
            from: carrier.at,
            helper: None,
            is_blitz: true,
        };
        let odds = block_from(c, &args);
        let keeps = reach * (1.0 - odds.attacker_down);
        let back = HitBack {
            attacker: carrier,
            target: marker,
            reach,
            stopped: 0.0,
            attacker_down: odds.attacker_down,
        };
        let value = reach * odds.knockdown * target_value(c, carrier, marker)
            - (1.0 - keeps) * (c.turnover + c.w.own_down + c.w.ball_loss)
            - hurt_hitting(c, back);
        (value > 0.0).then(|| Activation {
            player: carrier.clone(),
            action: Action::Blitz,
            intent: Intent::Blitz {
                target: marker.clone(),
                route: None,
            },
            tier: Tier::Blitz,
            value,
            own: None,
            rolls: Vec::new(),
        })
    };
    beside(c.board.theirs(), carrier)
        .filter_map(blitz)
        .collect()
}
