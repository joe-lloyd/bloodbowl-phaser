use alloc::{format, string::String, vec::Vec};
use core::borrow::Borrow;

use crate::{
    events::{BlockAnalysis, RouteRollKind},
    game::Match,
    ids::{PlayerId, TeamId},
    inducements::{
        match_inducements::rush_modifier,
        souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    },
    kickoff::{
        ball_conditions::{
            catch_modifier, lost_ball_handling, pass_modifier, pick_up_modifier,
        },
        drive_effects::effective_av,
    },
    rules::{
        marking::count_marking,
        pass_range::{PassRange, PassType},
        roll_targets::{required_roll, roll_label},
        weather::weather_effects,
    },
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::{
        player::Player,
        words::{Stat, Weather},
    },
    validators::foul_validator::{FoulAnalysis, analyze_foul},
};

pub use crate::rules::marking::marking_players;

const PRESENCE_REACH: i32 = 3;

fn bonus(player: &Player, skill: Skill) -> i32 {
    i32::from(player.has(skill))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DodgeMarks {
    pub marking: i32,
    pub tail: bool,
}

pub fn dodge_targets_for(player: &Player) -> impl Fn(DodgeMarks, i32) -> i32 + use<> {
    let agility = player.stats.get(Stat::Ag);
    let is_stunty = player.has(Skill::Stunty);
    let knack = bonus(player, Skill::Titchy) + bonus(player, Skill::TwoHeads);
    move |DodgeMarks { marking, tail }, extra| {
        let marks = if is_stunty { 0 } else { marking };
        required_roll(agility, extra - marks - i32::from(tail) + knack)
    }
}

#[derive(Clone, Copy)]
pub struct StepBetween<'a> {
    pub player: &'a Player,
    pub from: Square,
    pub to: Square,
    pub opponents: &'a [&'a Player],
}

impl StepBetween<'_> {
    fn is_held_by_a_tail(&self) -> bool {
        marking_players(self.from, self.opponents).any(|rival| rival.has(Skill::PrehensileTail))
    }
}

#[must_use]
pub fn dodge_target(step: &StepBetween, extra: i32) -> i32 {
    let marking = marking_players(step.to, step.opponents)
        .map(|rival| i32::from(!rival.has(Skill::Titchy)))
        .sum();
    let marks = DodgeMarks {
        marking,
        tail: step.is_held_by_a_tail(),
    };
    dodge_targets_for(step.player)(marks, extra)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct JumpMarks {
    pub leaving: i32,
    pub landing: i32,
    pub tail: bool,
}

fn jump_penalty(player: &Player, marks: JumpMarks) -> i32 {
    if player.has(Skill::Pogo) {
        return 0;
    }
    let penalty = marks.leaving.max(marks.landing) + i32::from(marks.tail);
    if player.has(Skill::Leap) && penalty > 1 {
        penalty - 1
    } else {
        penalty
    }
}

#[must_use]
pub fn jump_target_for(player: &Player, marks: JumpMarks, extra: i32) -> i32 {
    let legs = bonus(player, Skill::VeryLongLegs);
    required_roll(
        player.stats.get(Stat::Ag),
        legs + extra - jump_penalty(player, marks),
    )
}

#[must_use]
pub fn jump_target(step: &StepBetween) -> i32 {
    let marks = JumpMarks {
        leaving: count_marking(step.from, step.opponents),
        landing: count_marking(step.to, step.opponents),
        tail: step.is_held_by_a_tail(),
    };
    jump_target_for(step.player, marks, 0)
}

fn disturbing<P: Borrow<Player>>(player: &Player, opponents: &[P]) -> i32 {
    let Some(here) = player.at else {
        return 0;
    };
    let is_near = |other: &Player| {
        other
            .at
            .is_some_and(|at| at.distance(here) <= PRESENCE_REACH)
    };
    opponents
        .iter()
        .map(Borrow::borrow)
        .map(|other: &Player| i32::from(other.has(Skill::DisturbingPresence) && is_near(other)))
        .sum()
}

#[derive(Clone, Copy)]
pub struct PickupTargetArgs<'a, P = &'a Player> {
    pub player: &'a Player,
    pub square: Square,
    pub opponents: &'a [P],
}

pub type SecureBallTargetArgs<'a, P = &'a Player> = PickupTargetArgs<'a, P>;

fn handling<P: Borrow<Player>>(m: &Match, args: &PickupTargetArgs<P>) -> i32 {
    let &PickupTargetArgs {
        player,
        square,
        opponents,
    } = args;
    let conditions = pick_up_modifier(m);
    let ground = if player.has(Skill::BigHand) {
        conditions.max(0)
    } else {
        conditions - count_marking(square, opponents)
    };
    ground + souvenir_modifier(m, player.id, SouvenirRoll::PickUp)
}

#[must_use]
pub fn pickup_target<P: Borrow<Player>>(m: &Match, args: &PickupTargetArgs<P>) -> i32 {
    let arms = bonus(args.player, Skill::ExtraArms);
    required_roll(args.player.stats.get(Stat::Ag), handling(m, args) + arms)
}

#[must_use]
pub fn secure_ball_target<P: Borrow<Player>>(m: &Match, args: &SecureBallTargetArgs<P>) -> i32 {
    required_roll(2, handling(m, args))
}

#[must_use]
pub fn rush_roll_modifier(m: &Match, player: &Player) -> i32 {
    rush_modifier(m, player) - bonus(player, Skill::Drunkard)
}

#[must_use]
pub fn throw_conditions(m: &Match, thrower: &Player, pass_type: PassType) -> i32 {
    pass_modifier(m, pass_type) + souvenir_modifier(m, thrower.id, SouvenirRoll::Pass)
}

#[derive(Clone, Copy)]
pub struct CatchTargetArgs<'a, P = &'a Player> {
    pub player: &'a Player,
    pub opponents: &'a [P],
    pub origin: CatchOrigin,
}

fn nervous_marks<P: Borrow<Player>>(player: &Player, opponents: &[P]) -> i32 {
    if player.has(Skill::NervesOfSteel) {
        0
    } else {
        count_marking(player.at, opponents)
    }
}

#[must_use]
pub fn catch_target<P: Borrow<Player>>(m: &Match, args: &CatchTargetArgs<P>) -> i32 {
    let &CatchTargetArgs {
        player,
        opponents,
        origin,
    } = args;
    let dive = if origin == CatchOrigin::Pass {
        bonus(player, Skill::DivingCatch)
    } else {
        0
    };
    let modifier = catch_modifier(m) + souvenir_modifier(m, player.id, SouvenirRoll::Catch)
        - nervous_marks(player, opponents)
        - disturbing(player, opponents)
        + bonus(player, Skill::ExtraArms)
        + dive;
    required_roll(player.stats.get(Stat::Ag), modifier)
}

#[derive(Clone, Copy)]
pub struct PassThrow<'a, P = &'a Player> {
    pub player: &'a Player,
    pub opponents: &'a [P],
    pub conditions: i32,
    pub range: PassRange,
}

#[must_use]
pub fn pass_accuracy_modifier<P: Borrow<Player>>(throw: &PassThrow<P>) -> i32 {
    let &PassThrow {
        player,
        opponents,
        conditions,
        range,
    } = throw;
    let arm = match range.kind {
        PassType::QuickPass | PassType::ShortPass => Skill::Accurate,
        PassType::LongPass | PassType::LongBomb => Skill::Cannoneer,
    };
    range.modifier - nervous_marks(player, opponents) + conditions + bonus(player, arm)
        - disturbing(player, opponents)
}

#[must_use]
pub fn pass_target<P: Borrow<Player>>(throw: &PassThrow<P>) -> i32 {
    let ability = throw.player.stats.get(Stat::Pa);
    required_roll(ability, pass_accuracy_modifier(throw))
}

#[must_use]
pub fn team_mate_throw_target<P: Borrow<Player>>(
    m: &Match,
    (thrower, range): (&Player, PassRange),
    opponents: &[P],
) -> i32 {
    let modifier = range.modifier - count_marking(thrower.at, opponents)
        + bonus(thrower, Skill::StrongArm)
        + weather_effects(m.weather).passing_ability;
    required_roll(thrower.stats.get(Stat::Pa), modifier)
}

#[must_use]
pub fn bomb_throw_target<P: Borrow<Player>>(
    thrower: &Player,
    opponents: &[P],
    modifier: i32,
) -> i32 {
    let marking = count_marking(thrower.at, opponents);
    required_roll(thrower.stats.get(Stat::Pa), modifier - marking)
}

fn assist_lines(m: &Match, sides: [(&str, &[PlayerId]); 2]) -> Vec<String> {
    let number = |id: &PlayerId| {
        let player = m.find(*id)?;
        Some(format!("#{}", player.card.number))
    };
    sides
        .into_iter()
        .filter(|(_, players)| !players.is_empty())
        .map(|(side, players)| {
            let numbers: Vec<String> = players.iter().filter_map(number).collect();
            format!("{side} assists: {}", numbers.join(", "))
        })
        .collect()
}

fn strength_part(player: &Player, total: i32) -> String {
    let base = player.stats.get(Stat::St);
    if total == base {
        format!("{total}")
    } else {
        format!("{total} ({base} +{})", total - base)
    }
}

#[derive(Clone, Copy)]
pub struct BlockPreview<'a> {
    pub analysis: &'a BlockAnalysis,
    pub attacker: &'a Player,
    pub defender: &'a Player,
    pub viewer: TeamId,
}

impl BlockPreview<'_> {
    fn whose(&self, player: &Player) -> &'static str {
        if player.team == self.viewer {
            "Our"
        } else {
            "Their"
        }
    }

    fn dice(&self) -> String {
        let chooser = if self.analysis.is_uphill {
            self.defender
        } else {
            self.attacker
        };
        let count = self.analysis.dice_count;
        let dice = if count == 1 { "die" } else { "dice" };
        let picker = if chooser.team == self.viewer {
            "you"
        } else {
            "they"
        };
        format!("{count} {dice}, {picker} pick")
    }

    fn strength(&self) -> String {
        let attacking = strength_part(self.attacker, self.analysis.attacker_st);
        let defending = strength_part(self.defender, self.analysis.defender_st);
        format!("ST {attacking} vs {defending}")
    }

    fn assists(&self, m: &Match) -> Vec<String> {
        let analysis = self.analysis;
        let sides: [&[PlayerId]; 2] = [&analysis.attacker_assists, &analysis.defender_assists];
        let [attacking, defending] = sides;
        if self.attacker.team == self.viewer {
            assist_lines(m, [("Our", attacking), ("Their", defending)])
        } else {
            assist_lines(m, [("Our", defending), ("Their", attacking)])
        }
    }

    fn dodge_note(&self) -> Option<String> {
        let does_cancel = self.attacker.has(Skill::Tackle);
        self.defender.has(Skill::Dodge).then(|| {
            if does_cancel {
                format!("{} Tackle cancels Dodge", self.whose(self.attacker))
            } else {
                let whose = self.whose(self.defender);
                format!("{whose} Dodge: Stumble becomes Push")
            }
        })
    }

    fn notes(&self) -> impl Iterator<Item = String> + use<> {
        let (attacker, defender) = (self.attacker, self.defender);
        let safe = |player: &Player| {
            player
                .has(Skill::Block)
                .then(|| format!("{} Block: safe on Both Down", self.whose(player)))
        };
        let can_wrestle = attacker.has(Skill::Wrestle) || defender.has(Skill::Wrestle);
        let defending = self.whose(defender);
        let cover = self.analysis.barricade_cover;
        [
            cover.then(|| format!("{defending} Barricade: +1 ST")),
            self.dodge_note(),
            safe(defender),
            safe(attacker),
            can_wrestle.then(|| "Wrestle: both may go Prone on Both Down".into()),
            defender
                .has(Skill::StandFirm)
                .then(|| format!("{defending} Stand Firm: may refuse a Push")),
        ]
        .into_iter()
        .flatten()
    }

    #[must_use]
    pub fn lines(&self, m: &Match) -> Vec<String> {
        [self.dice(), self.strength()]
            .into_iter()
            .chain(self.assists(m))
            .chain(self.notes())
            .collect()
    }
}

#[must_use]
pub const fn route_roll_name(kind: RouteRollKind) -> &'static str {
    match kind {
        RouteRollKind::Dodge => "Dodge",
        RouteRollKind::Jump => "Jump",
        RouteRollKind::Rush => "Rush",
        RouteRollKind::Barricade => "Reckless crossing",
        RouteRollKind::Pickup => "Pick up",
        RouteRollKind::SecureBall => "Secure the Ball",
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FoulPreview {
    pub analysis: FoulAnalysis,
    pub lines: Vec<String>,
    pub target: i32,
}

#[must_use]
pub fn foul_preview(
    m: &Match,
    (fouler, target): (&Player, &Player),
    players: &[&Player],
) -> FoulPreview {
    let analysis = analyze_foul(fouler, target, players);
    let is_locked = target.has(Skill::IronHardSkin);
    let is_dirty = fouler.has(Skill::DirtyPlayer) && !is_locked;
    let modifier = if is_locked {
        0
    } else {
        analysis.modifier + i32::from(is_dirty)
    };
    let needed = effective_av(m, target) - modifier;
    let (ours, theirs) = (&analysis.offensive_assists, &analysis.defensive_assists);
    let is_alone = fouler.has(Skill::LoneFouler) && ours.is_empty() && theirs.is_empty();
    let notes = [
        is_alone.then_some("Lone Fouler may re-roll the armour roll"),
        is_locked.then_some("Iron Hard Skin cancels armour modifiers"),
        is_dirty.then_some("Includes Dirty Player on armour"),
        Some("A double sends the fouler off."),
    ];
    let lines = [roll_label("Armour", needed)]
        .into_iter()
        .chain(assist_lines(m, [("Our", ours), ("Their", theirs)]))
        .chain(notes.into_iter().flatten().map(String::from))
        .collect();
    FoulPreview {
        analysis,
        lines,
        target: needed,
    }
}

#[derive(Clone, Copy)]
pub struct InterceptModifiersArgs<'a, P = &'a Player> {
    pub interceptor: &'a Player,
    pub corridor_modifier: i32,
    pub passing_team: &'a [P],
    pub weather: Weather,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InterceptModifiers {
    pub base: i32,
    pub marking: i32,
    pub total: i32,
}

#[must_use]
pub fn intercept_modifiers<P: Borrow<Player>>(
    args: &InterceptModifiersArgs<P>,
) -> InterceptModifiers {
    let &InterceptModifiersArgs {
        interceptor,
        corridor_modifier,
        passing_team,
        weather,
    } = args;
    let marking = count_marking(interceptor.at, passing_team);
    let base = corridor_modifier
        + 2 * bonus(interceptor, Skill::VeryLongLegs)
        + bonus(interceptor, Skill::ExtraArms)
        + weather_effects(weather).ball_handling;
    InterceptModifiers {
        base,
        marking,
        total: base - marking,
    }
}

#[derive(Clone, Copy)]
pub struct InterceptTargetArgs<'a, P = &'a Player> {
    pub interceptor: &'a Player,
    pub corridor_modifier: i32,
    pub passing_team: &'a [P],
}

#[must_use]
pub fn intercept_target<P: Borrow<Player>>(m: &Match, args: &InterceptTargetArgs<P>) -> i32 {
    let &InterceptTargetArgs {
        interceptor,
        corridor_modifier,
        passing_team,
    } = args;
    let modifiers = InterceptModifiersArgs {
        interceptor,
        corridor_modifier,
        passing_team,
        weather: m.weather,
    };
    let modifier = intercept_modifiers(&modifiers).total
        + lost_ball_handling(m)
        + souvenir_modifier(m, interceptor.id, SouvenirRoll::Intercept);
    intercept_need(interceptor, modifier)
}

#[must_use]
pub fn intercept_need(interceptor: &Player, modifier: i32) -> i32 {
    required_roll(interceptor.stats.get(Stat::Ag), modifier)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InterceptLine {
    pub accurate: i32,
    pub inaccurate: i32,
}

#[must_use]
pub fn bomb_intercept_preview_line<P: Borrow<Player>>(
    interceptor: &Player,
    throwing_team: &[P],
) -> InterceptLine {
    let marking = count_marking(interceptor.at, throwing_team);
    InterceptLine {
        accurate: intercept_need(interceptor, -3 - marking),
        inaccurate: intercept_need(interceptor, -2 - marking),
    }
}

#[must_use]
pub fn intercept_preview_line<P: Borrow<Player>>(
    m: &Match,
    interceptor: &Player,
    passing_team: &[P],
) -> InterceptLine {
    let target = |corridor_modifier| {
        let args = InterceptTargetArgs {
            interceptor,
            corridor_modifier,
            passing_team,
        };
        intercept_target(m, &args)
    };
    InterceptLine {
        accurate: target(-3),
        inaccurate: target(-2),
    }
}

impl InterceptLine {
    #[must_use]
    pub fn text(self, interceptor: &Player) -> String {
        let name = format!("Intercept #{}", interceptor.card.number);
        let accurate = roll_label(&name, self.accurate);
        if self.accurate == self.inaccurate {
            accurate
        } else {
            format!("{accurate}, if inaccurate {}+", self.inaccurate)
        }
    }
}
