use alloc::vec::Vec;

use domain::{
    deathbowl::points::points_for,
    events::PointsReason,
    ids::PlayerId,
    inducements::bribes::bribes_left,
    rules::{
        injury_tables::{Knockout, knockout_recovery_target},
        team_allegiance::{BRIBERY_AND_CORRUPTION, has_team_special_rule},
        team_value::player_value,
    },
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        questions::AssistAction,
        words::{Action, KeyWord, Stat, Status},
    },
    validators::assist_validator::{AssistQuestion, lends_assist_beside},
    variants::FoulRetribution,
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::Context,
    block_activations::threat_value,
    board::{Board, FieldPlayer, neighbours, standing},
    board_memo::Family,
    cells::{Key, key},
    chance::d6,
    exact::pow,
    injuries::{InjuryRules, armour_hit, fall_casualty_chance, injury_rules, two_d6},
    late_plans::injury_risk_value,
    player_worth::loss_scale,
    routes::{Route, Routes},
};

const LINEMAN_VALUE: f64 = 50_000.0;
const PAIRS: f64 = 36.0;
const RETRIBUTION_CHANCE: f64 = 1.0 / 2.0;
const SWAYED: f64 = 1.0 / 3.0;
const SWAYED_AGAIN: f64 = 1.0 / 3.0 + (1.0 / 6.0) * (1.0 / 3.0);
const BRIBED: f64 = 5.0 / 6.0;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct FoulOdds {
    pub casualty: f64,
    pub serious: f64,
    pub ko: f64,
    pub stun: f64,
    pub spotted: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FoulAssists {
    pub modifier: i32,
    pub none: bool,
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct FoulCase {
    needs: i32,
    dirt: i32,
    dirt_on_armour: i32,
    stunned_up_to: i32,
    ko_up_to: i32,
    is_sneaky: bool,
    is_lone: bool,
    does_regenerate: bool,
}

struct Bands {
    stunned_up_to: i32,
    ko_up_to: i32,
}

fn injury_bands(target: &Player, rules: InjuryRules) -> Bands {
    let is_stunty = target.has(Skill::Stunty) && rules.casualties;
    let thick = i32::from(target.has(Skill::ThickSkull));
    Bands {
        stunned_up_to: if is_stunty { 6 } else { 7 } + thick,
        ko_up_to: if is_stunty { 8 } else { 9 },
    }
}

fn foul_case(
    rules: InjuryRules,
    (fouler, target): (&Player, &Player),
    assists: FoulAssists,
) -> FoulCase {
    let is_locked = target.has(Skill::IronHardSkin);
    let dirt = i32::from(fouler.has(Skill::DirtyPlayer));
    let Bands {
        stunned_up_to,
        ko_up_to,
    } = injury_bands(target, rules);
    FoulCase {
        needs: target.stats.get(Stat::Av)
            - rules.foul
            - if is_locked { 0 } else { assists.modifier },
        dirt,
        dirt_on_armour: if is_locked { 0 } else { dirt },
        stunned_up_to,
        ko_up_to,
        is_sneaky: fouler.has(Skill::SneakyGit),
        is_lone: fouler.has(Skill::LoneFouler) && assists.none,
        does_regenerate: target.has(Skill::Regeneration) && rules.casualties,
    }
}

#[derive(Clone, Copy)]
struct Pair {
    one: i32,
    other: i32,
    chance: f64,
}

impl Pair {
    fn each(chance: f64) -> impl Iterator<Item = Self> {
        (1..=6).flat_map(move |one| {
            (1..=6).map(move |other| Self {
                one,
                other,
                chance: chance / PAIRS,
            })
        })
    }

    const fn total(self) -> i32 {
        self.one + self.other
    }

    const fn is_double(self) -> bool {
        self.one == self.other
    }
}

struct FoulTally {
    foul: FoulCase,
    removed: f64,
    odds: FoulOdds,
}

impl FoulTally {
    fn injury(&mut self, armour: Pair, bonus: i32) {
        let regenerates = if self.foul.does_regenerate { 0.5 } else { 1.0 };
        for roll in Pair::each(armour.chance) {
            let total = roll.total() + bonus;
            if armour.is_double() || roll.is_double() {
                self.odds.spotted += roll.chance;
            }
            if total > self.foul.ko_up_to {
                self.removed += roll.chance * regenerates;
            } else if total > self.foul.stunned_up_to {
                self.odds.ko += roll.chance;
            } else {
                self.odds.stun += roll.chance;
            }
        }
    }

    fn settle(&mut self, armour: Pair) {
        let FoulCase {
            needs,
            dirt_on_armour,
            is_sneaky,
            ..
        } = self.foul;
        if armour.total() + dirt_on_armour >= needs {
            self.injury(armour, 0);
        } else if armour.is_double() && !is_sneaky {
            self.odds.spotted += armour.chance;
        }
    }

    fn does_break(&mut self, armour: Pair) -> bool {
        let does_break = armour.total() >= self.foul.needs;
        if does_break {
            self.injury(armour, self.foul.dirt);
        }
        does_break
    }

    fn roll(&mut self) {
        for armour in Pair::each(1.0) {
            if self.does_break(armour) {
                continue;
            }
            if !self.foul.is_lone {
                self.settle(armour);
                continue;
            }
            for again in Pair::each(armour.chance) {
                if !self.does_break(again) {
                    self.settle(again);
                }
            }
        }
    }
}

fn rolled_odds(foul: FoulCase, rules: InjuryRules) -> FoulOdds {
    let mut tally = FoulTally {
        foul,
        removed: 0.0,
        odds: FoulOdds::default(),
    };
    tally.roll();
    let FoulTally { removed, odds, .. } = tally;
    if rules.casualties {
        FoulOdds {
            casualty: removed,
            ..odds
        }
    } else {
        FoulOdds {
            serious: removed,
            ..odds
        }
    }
}

struct RolledFouls;

impl Family for RolledFouls {
    type Key = FoulCase;
    type Value = FoulOdds;
}

#[must_use]
pub fn foul_odds(board: &Board, pair: (&Player, &Player), assists: FoulAssists) -> FoulOdds {
    let rules = injury_rules(&board.game.format);
    let foul = foul_case(rules, pair, assists);
    board
        .ground
        .memo
        .get_or::<RolledFouls>(foul, || rolled_odds(foul, rules))
}

fn worth(player: &Player) -> f64 {
    f64::from(player_value(player)) / LINEMAN_VALUE
}

fn send_off_cost(c: &Context, fouler: &Player) -> f64 {
    c.w.sent_off * pow(worth(fouler), 2) * loss_scale(c.valuer(), fouler.team)
}

struct Spotted {
    sent_off: f64,
    turnover: f64,
}

fn spotted_chances(c: &Context, fouler: &Player) -> Spotted {
    let game = c.board.game;
    if !game.format.rules.has_referee {
        return Spotted {
            sent_off: 0.0,
            turnover: 0.0,
        };
    }
    let is_used = game
        .bribery_rerolls_used
        .iter()
        .flatten()
        .any(|used| *used == fouler.team);
    let team = game.find_team(fouler.team).filter(|_| !is_used);
    let is_corrupt =
        team.is_some_and(|team| has_team_special_rule(game, team, BRIBERY_AND_CORRUPTION));
    let swayed = if is_corrupt { SWAYED_AGAIN } else { SWAYED };
    let bribed = if bribes_left(game, fouler.team) > 0 {
        BRIBED
    } else {
        0.0
    };
    let sent_off = (1.0 - swayed) * (1.0 - bribed);
    Spotted {
        sent_off,
        turnover: swayed + sent_off,
    }
}

#[must_use]
pub fn spotted_price(c: &Context, fouler: &Player) -> f64 {
    let Spotted { sent_off, turnover } = spotted_chances(c, fouler);
    sent_off * send_off_cost(c, fouler) + turnover * c.turn_left
}

#[derive(Clone, Copy)]
pub struct FoulAtArgs<'b> {
    pub fouler: &'b FieldPlayer,
    pub target: &'b Player,
    pub at: Square,
}

#[derive(Clone, Copy)]
struct AssistSide<'b> {
    subject: &'b Player,
    opponent: &'b Player,
    at: Square,
}

fn count_assists(board: &Board, side: AssistSide) -> i32 {
    let AssistSide {
        subject,
        opponent,
        at,
    } = side;
    let does_lend = |mate: &&FieldPlayer| {
        mate.at.is_beside(at)
            && mate.team == subject.team
            && mate.id != subject.id
            && lends_assist_beside(&AssistQuestion {
                assister: mate,
                opponent,
                involved: &[opponent.id],
                all_players: board.everyone(),
                action: AssistAction::Foul,
                active_team: None,
            })
    };
    board.everyone().iter().filter(does_lend).map(|_| 1).sum()
}

fn odds_at(c: &Context, args: FoulAtArgs) -> FoulOdds {
    let FoulAtArgs { fouler, target, at } = args;
    let helping = target.at.map_or(0, |at| {
        count_assists(
            &c.board,
            AssistSide {
                subject: fouler,
                opponent: target,
                at,
            },
        )
    });
    let hindering = count_assists(
        &c.board,
        AssistSide {
            subject: target,
            opponent: fouler,
            at,
        },
    );
    let assists = FoulAssists {
        modifier: helping - hindering,
        none: helping == 0 && hindering == 0,
    };
    foul_odds(&c.board, (fouler, target), assists)
}

#[must_use]
pub fn spotted_chance(c: &Context, args: FoulAtArgs) -> f64 {
    odds_at(c, args).spotted
}

fn serious_knock_out(c: &Context) -> f64 {
    let table = c.board.game.format.rules.short_injuries;
    let stays_out = |knockout| 1.0 - d6(knockout_recovery_target(table, knockout));
    let mild = stays_out(Knockout::Ordinary);
    let knock_out = c.w.foul_knock_out;
    knock_out + ((c.casualty - knock_out) * (stays_out(Knockout::Serious) - mild)) / (1.0 - mild)
}

struct FoulPrices {
    casualty: f64,
    serious: f64,
    knock_out: f64,
    point: f64,
    removed: f64,
    spotted: f64,
}

impl FoulPrices {
    fn of(c: &Context, target: &FieldPlayer, spotted: f64) -> Self {
        Self {
            casualty: c.casualty,
            serious: serious_knock_out(c),
            knock_out: c.w.foul_knock_out,
            point: c.w.point,
            removed: c.w.scorer_out * c.removal(target).scorer + threat_value(c, target),
            spotted,
        }
    }

    fn value(&self, odds: &FoulOdds) -> f64 {
        let points = |reason| f64::from(points_for(reason));
        let off_pitch = odds.casualty + odds.serious + odds.ko;
        odds.casualty * self.casualty
            + odds.serious * self.serious
            + odds.ko * self.knock_out
            + self.point
                * (odds.casualty * points(PointsReason::Casualty)
                    + odds.ko * points(PointsReason::Ko)
                    + odds.stun * points(PointsReason::Stun))
            + off_pitch * self.removed
            - odds.spotted * self.spotted
    }
}

#[must_use]
pub fn foul_value(
    c: &Context,
    (fouler, target): (&FieldPlayer, &FieldPlayer),
    odds: &FoulOdds,
) -> f64 {
    FoulPrices::of(c, target, spotted_price(c, fouler)).value(odds)
}

#[must_use]
pub fn foul_at(c: &Context, (fouler, target): (&FieldPlayer, &FieldPlayer), at: Square) -> f64 {
    let odds = odds_at(c, FoulAtArgs { fouler, target, at });
    Retribution::of(c, fouler).after(foul_value(c, (fouler, target), &odds))
}

struct BoardFouls;

impl Family for BoardFouls {
    type Key = (PlayerId, PlayerId, Key);
    type Value = FoulOdds;
}

fn board_odds(c: &Context, args: FoulAtArgs) -> FoulOdds {
    let slot = (args.fouler.id, args.target.id, key(args.at));
    c.board.memo.get_or::<BoardFouls>(slot, || odds_at(c, args))
}

fn sand_knock_down(c: &Context, fouler: &FieldPlayer) -> f64 {
    let format = &c.board.game.format;
    let hurt = armour_hit(format, fouler, injury_rules(format).knockdown).casualty;
    c.w.own_down * worth(fouler) + hurt * injury_risk_value(c, fouler)
}

enum Retribution {
    None,
    Rock(f64),
    Sand(f64),
}

impl Retribution {
    fn of(c: &Context, fouler: &FieldPlayer) -> Self {
        match c.board.game.format.rules.foul_retribution {
            FoulRetribution::None => Self::None,
            FoulRetribution::Rock => {
                let punished = c.turn_left + c.w.own_down;
                Self::Rock(RETRIBUTION_CHANCE * two_d6(fouler.stats.get(Stat::Av) - 1) * punished)
            }
            FoulRetribution::Sand => {
                Self::Sand(RETRIBUTION_CHANCE * (c.turn_left + sand_knock_down(c, fouler)))
            }
        }
    }

    fn after(&self, value: f64) -> f64 {
        match self {
            Self::None => value,
            Self::Rock(cost) => value - cost,
            Self::Sand(cost) => (1.0 - RETRIBUTION_CHANCE) * value - cost,
        }
    }
}

struct Fouling<'b> {
    fouler: &'b FieldPlayer,
    routes: &'b Routes,
    spotted: f64,
    fall: f64,
    retribution: Retribution,
}

struct Foul<'b> {
    target: &'b FieldPlayer,
    route: Option<&'b Route>,
    value: f64,
}

impl<'b> Fouling<'b> {
    fn is_free(&self, board: &Board, at: Square) -> bool {
        board
            .occupant(at)
            .is_none_or(|there| there.id == self.fouler.id)
    }

    fn best_on(&self, c: &Context, target: &'b FieldPlayer) -> impl Iterator<Item = Foul<'b>> {
        let prices = FoulPrices::of(c, target, self.spotted);
        let open =
            neighbours(&c.board.game.format, target.at).filter(|at| self.is_free(&c.board, *at));
        open.filter_map(move |at| {
            let route = self.routes.get(at);
            if route.is_none() && at != self.fouler.at {
                return None;
            }
            let chance = route.map_or(1.0, Route::chance);
            let odds = board_odds(
                c,
                FoulAtArgs {
                    fouler: self.fouler,
                    target,
                    at,
                },
            );
            let worth = self.retribution.after(prices.value(&odds));
            Some(Foul {
                target,
                route,
                value: chance * worth - (1.0 - chance) * self.fall,
            })
        })
    }
}

fn is_down(player: &Player) -> bool {
    player.is(Status::Prone) || player.is(Status::Stunned)
}

fn can_foul(c: &Context, fouler: &FieldPlayer) -> bool {
    standing(fouler)
        && !fouler.has_keyword(KeyWord::BigGuy)
        && c.available.allows(fouler.id, Action::Foul)
}

#[must_use]
pub fn foul_activations(c: &Context, fouler: &FieldPlayer) -> Vec<Activation> {
    let mut lying = c
        .board
        .theirs()
        .iter()
        .filter(|target| is_down(target))
        .peekable();
    if lying.peek().is_none() || !can_foul(c, fouler) {
        return Vec::new();
    }
    let hurt = fall_casualty_chance(&c.board.game.format, fouler) * injury_risk_value(c, fouler);
    let fouling = Fouling {
        fouler,
        routes: &c.routes(fouler),
        spotted: spotted_price(c, fouler),
        fall: c.turnover + c.w.own_down + hurt,
        retribution: Retribution::of(c, fouler),
    };
    let fouls = lying.flat_map(|target| fouling.best_on(c, target));
    let best = fouls.fold(None, |best: Option<Foul>, foul| match best {
        Some(best) if foul.value <= best.value => Some(best),
        Some(_) | None => Some(foul),
    });
    let plan = best.map(
        |Foul {
             target,
             route,
             value,
         }| Activation {
            player: fouler.clone(),
            action: Action::Foul,
            intent: Intent::Foul {
                target: target.clone(),
                route: route.cloned(),
            },
            tier: Tier::Risky,
            value,
            own: None,
            rolls: route.map_or_default(Route::rolls),
        },
    );
    plan.into_iter().collect()
}
