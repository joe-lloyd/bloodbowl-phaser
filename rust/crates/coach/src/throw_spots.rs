use alloc::{rc::Rc, vec::Vec};
use core::cell::OnceCell;

use domain::{
    rules::{
        pass_range::{PassRange, PassType},
        roll_preview::{PassThrow, pass_accuracy_modifier, throw_conditions},
        roll_targets::{AccuracyRoll, required_roll},
    },
    skill::Skill,
    square::Square,
    state::{player::Player, words::Stat},
};

use crate::{
    activation_context::Context,
    board::{FieldPlayer, neighbours},
    board_memo::Family,
    cells::{Key, key},
    chance::{CERTAIN, IMPOSSIBLE, RollKind, RollTarget},
    desk::Ground,
    interception::not_intercepted,
    moved_to::moved_to,
    pass_range::pass_range,
    routes::Route,
    scatter_odds::{AccuracyCounts, Fall, Scatter, accuracy_counts, scatter_from},
    set_piece_rolls::{PassCard, SET_PIECE_ROLL},
};

#[derive(Clone, Copy)]
pub struct Aimed<'b> {
    pub thrower: &'b FieldPlayer,
    pub mate: &'b FieldPlayer,
    pub aim: Square,
    pub range: PassRange,
    pub opponents: &'b [FieldPlayer],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PassOdds {
    pub target: i32,
    pub clear: i32,
    pub strays: f64,
}

#[must_use]
pub fn lands_for_catch(c: &Context, mate: &FieldPlayer, aim: Square) -> f64 {
    let places = scatter_from(&c.board.ground, aim, Scatter::Pass);
    let share_at = |at| {
        places
            .iter()
            .find(|place| place.fall == Fall::On(at))
            .map_or(IMPOSSIBLE, |place| place.share)
    };
    if !mate.has(Skill::DivingCatch) {
        return share_at(aim);
    }
    let is_open = |at: &Square| {
        c.board
            .occupant(*at)
            .is_none_or(|sitter| sitter.id == mate.id)
    };
    neighbours(&c.board.game.format, aim)
        .filter(is_open)
        .fold(share_at(aim), |sum, at| sum + share_at(at))
}

fn odds_for(pa: i32, modifier: i32, lands: impl FnOnce() -> f64) -> PassOdds {
    let AccuracyCounts { accurate, fumble } = accuracy_counts(pa, modifier, AccuracyRoll::Pass);
    let inaccurate = f64::from(6 - accurate - fumble) / 6.0;
    PassOdds {
        target: required_roll(pa, modifier),
        clear: fumble + 1,
        strays: if inaccurate > 0.0 {
            inaccurate * lands()
        } else {
            0.0
        },
    }
}

#[must_use]
pub fn pass_odds(c: &Context, aimed: &Aimed) -> PassOdds {
    let Aimed {
        thrower,
        mate,
        aim,
        range,
        opponents,
    } = *aimed;
    let conditions = throw_conditions(c.board.game, thrower, range.kind);
    let modifier = pass_accuracy_modifier(&PassThrow {
        player: thrower,
        opponents,
        conditions,
        range,
    });
    odds_for(thrower.stats.get(Stat::Pa), modifier, || {
        lands_for_catch(c, mate, aim)
    })
}

pub struct ThrowStand {
    pub route: Option<Route>,
    at: Square,
    ease: i32,
    rolls: Vec<u16>,
}

const fn step_code(kind: RollKind) -> u16 {
    match kind {
        RollKind::Dodge => 0,
        RollKind::Jump => 16,
        RollKind::Rush => 32,
        RollKind::Barricade => 48,
        RollKind::Pickup => 64,
        RollKind::Secure => 80,
        RollKind::Catch | RollKind::Pass | RollKind::Throw | RollKind::Landing => 96,
    }
}

fn roll_code(roll: &RollTarget) -> u16 {
    let target = u16::try_from(roll.target).unwrap_or(0) & 7;
    step_code(roll.kind) + 2 * target + u16::from(roll.no_skill_reroll)
}

fn roll_codes(route: &Route) -> Vec<u16> {
    let mut codes: Vec<u16> = route.rolls().iter().map(roll_code).collect();
    codes.sort_unstable();
    codes
}

const EASY: PassRange = PassRange {
    kind: PassType::QuickPass,
    modifier: 0,
};

fn ease_of(c: &Context, thrower: &Player) -> i32 {
    pass_accuracy_modifier(&PassThrow {
        player: thrower,
        opponents: c.board.theirs(),
        conditions: 0,
        range: EASY,
    })
}

#[must_use]
pub fn throw_stands(
    c: &Context,
    carrier: &FieldPlayer,
    routes: impl Iterator<Item = Route>,
) -> Vec<ThrowStand> {
    let home = ease_of(c, carrier);
    let mut thrower = Player::clone(carrier);
    let mut stand = |route: Route| {
        thrower.now.at = Some(route.to);
        let ease = ease_of(c, &thrower) - home;
        ThrowStand {
            at: route.to,
            ease,
            rolls: roll_codes(&route),
            route: Some(route),
        }
    };
    routes.map(&mut stand).collect()
}

struct Stands;

impl Family for Stands {
    type Key = u32;
    type Value = Rc<[ThrowStand]>;
}

#[must_use]
pub fn throw_squares(c: &Context, carrier: &FieldPlayer) -> Rc<[ThrowStand]> {
    c.shared_memo()
        .get_or::<Stands>(c.board.serial_of(carrier), || {
            let here = ThrowStand {
                route: None,
                at: carrier.at,
                ease: 0,
                rolls: Vec::new(),
            };
            let walks = throw_stands(c, carrier, c.plain_routes(carrier).iter().cloned());
            [here].into_iter().chain(walks).collect()
        })
}

impl ThrowStand {
    #[must_use]
    pub fn is_in_ruler(&self, ground: &Ground, aim: Square) -> bool {
        range_between(ground, self.at, aim).is_some()
    }
}

struct Ranges;

impl Family for Ranges {
    type Key = (Key, Key);
    type Value = Option<PassRange>;
}

fn range_between(ground: &Ground, from: Square, to: Square) -> Option<PassRange> {
    let range = || pass_range(&ground.format, from, to);
    if ground.format.layout.obstacles.is_empty() {
        return range();
    }
    ground.memo.get_or::<Ranges>((key(from), key(to)), range)
}

#[derive(Clone, Copy)]
pub struct SpotArgs<'b, 'a> {
    pub c: &'b Context<'a>,
    pub carrier: &'b FieldPlayer,
    pub mate: &'b FieldPlayer,
    pub card: PassCard,
}

#[derive(Clone, Copy)]
pub struct ThrowSpot<'s> {
    pub stand: &'s ThrowStand,
    pub throw_roll: i32,
    pub strays: f64,
    pub intercepted: f64,
}

struct Thrower<'b, 'a> {
    args: SpotArgs<'b, 'a>,
    pa: i32,
    ease: [(PassType, i32); 4],
    lands: OnceCell<f64>,
}

const KINDS: [PassType; 4] = [
    PassType::QuickPass,
    PassType::ShortPass,
    PassType::LongPass,
    PassType::LongBomb,
];

impl<'b, 'a> Thrower<'b, 'a> {
    fn of(args: SpotArgs<'b, 'a>) -> Self {
        let SpotArgs { c, carrier, .. } = args;
        let opponents = c.board.theirs();
        let ease = KINDS.map(|kind| {
            let conditions = throw_conditions(c.board.game, carrier, kind);
            let range = PassRange { kind, modifier: 0 };
            (
                kind,
                pass_accuracy_modifier(&PassThrow {
                    player: carrier,
                    opponents,
                    conditions,
                    range,
                }),
            )
        });
        Self {
            args,
            pa: carrier.stats.get(Stat::Pa),
            ease,
            lands: OnceCell::new(),
        }
    }

    fn odds(&self, stand: &ThrowStand) -> Option<(i32, f64)> {
        let SpotArgs { c, mate, card, .. } = self.args;
        let range = range_between(&c.board.ground, stand.at, mate.at)?;
        if card == PassCard::SetPiece {
            return Some((SET_PIECE_ROLL, IMPOSSIBLE));
        }
        let ease = self
            .ease
            .iter()
            .find(|(kind, _)| *kind == range.kind)
            .map_or(0, |(_, ease)| *ease);
        let lands = || *self.lands.get_or_init(|| lands_for_catch(c, mate, mate.at));
        let odds = odds_for(self.pa, range.modifier + ease + stand.ease, lands);
        Some((odds.target, odds.strays))
    }

    fn intercepted(&self, stand: &ThrowStand) -> f64 {
        let SpotArgs {
            c, carrier, mate, ..
        } = self.args;
        match &stand.route {
            Some(route) => {
                not_intercepted(&c.board, &moved_to(&c.board, carrier, route.to), mate.at)
            }
            None => not_intercepted(&c.board, carrier, mate.at),
        }
    }
}

fn is_within(inner: &[u16], outer: &[u16]) -> bool {
    let mut left = outer.iter();
    inner
        .iter()
        .all(|roll| left.by_ref().any(|other| other == roll))
}

fn is_no_worse(a: &ThrowSpot, b: &ThrowSpot) -> bool {
    a.throw_roll <= b.throw_roll
        && a.strays >= b.strays
        && a.intercepted >= b.intercepted
        && is_within(&a.stand.rolls, &b.stand.rolls)
}

#[must_use]
pub fn throw_spots<'s>(args: SpotArgs, throw_from: &'s [ThrowStand]) -> Vec<ThrowSpot<'s>> {
    let thrower = Thrower::of(args);
    let mut spots: Vec<ThrowSpot> = Vec::new();
    for stand in throw_from {
        let Some((throw_roll, strays)) = thrower.odds(stand) else {
            continue;
        };
        let hoped = ThrowSpot {
            stand,
            throw_roll,
            strays,
            intercepted: CERTAIN,
        };
        if spots.iter().any(|spot| is_no_worse(spot, &hoped)) {
            continue;
        }
        let spot = ThrowSpot {
            intercepted: thrower.intercepted(stand),
            ..hoped
        };
        if !spots.iter().any(|known| is_no_worse(known, &spot)) {
            spots.retain(|known| !is_no_worse(&spot, known));
            spots.push(spot);
        }
    }
    spots
}
