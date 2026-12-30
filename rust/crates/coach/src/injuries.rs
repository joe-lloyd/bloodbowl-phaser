use domain::{
    deathbowl::points::points_for,
    events::PointsReason,
    skill::Skill,
    state::{player::Player, words::Stat},
    variants::{Format, InjuryTable},
};

const TWO_D6_HITS: [f64; 13] = [
    36.0, 36.0, 36.0, 35.0, 33.0, 30.0, 26.0, 21.0, 15.0, 10.0, 6.0, 3.0, 1.0,
];
const TWO_D6_ROLLS: f64 = 36.0;
const CLAWS_BREAK: i32 = 8;

#[must_use]
pub fn two_d6(target: i32) -> f64 {
    let hits = usize::try_from(target.max(0))
        .ok()
        .and_then(|target| TWO_D6_HITS.get(target));
    hits.copied().unwrap_or(0.0) / TWO_D6_ROLLS
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InjuryRules {
    pub knockdown: i32,
    pub fall: i32,
    pub foul: i32,
    pub casualties: bool,
}

#[must_use]
pub fn injury_rules(format: &Format) -> InjuryRules {
    let armour = format.rules.armour;
    InjuryRules {
        knockdown: armour.knocked_down_or_falls_over,
        fall: armour
            .failed_dodge_or_rush
            .unwrap_or(armour.knocked_down_or_falls_over),
        foul: armour.foul,
        casualties: format.rules.short_injuries != InjuryTable::BeachBowl,
    }
}

fn armour_of(player: &Player) -> i32 {
    player.stats.get(Stat::Av)
}

fn casualty_target(player: &Player, rules: InjuryRules) -> i32 {
    if player.has(Skill::Stunty) && rules.casualties {
        9
    } else {
        10
    }
}

fn regenerated(player: &Player, rules: InjuryRules) -> f64 {
    if player.has(Skill::Regeneration) && rules.casualties {
        0.5
    } else {
        1.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Blow {
    pub claws: bool,
    pub blow: i32,
}

fn blow_of(attacker: &Player, defender: &Player) -> Blow {
    Blow {
        claws: attacker.has(Skill::Claws) && !defender.has(Skill::IronHardSkin),
        blow: i32::from(attacker.has(Skill::MightyBlow)),
    }
}

struct Breaks {
    plain: f64,
    helped: f64,
}

fn breaks(format: &Format, defender: &Player, Blow { claws, blow }: Blow) -> Breaks {
    let knockdown = injury_rules(format).knockdown;
    let break_with = |modifier: i32| {
        let target = armour_of(defender) - modifier - knockdown;
        two_d6(if claws {
            target.min(CLAWS_BREAK)
        } else {
            target
        })
    };
    let helped = if defender.has(Skill::IronHardSkin) {
        0
    } else {
        blow
    };
    Breaks {
        plain: break_with(0),
        helped: break_with(helped),
    }
}

#[must_use]
pub fn casualty_chance(format: &Format, attacker: &Player, defender: &Player) -> f64 {
    knockdown_casualty(format, defender, blow_of(attacker, defender))
}

#[must_use]
pub fn knockdown_casualty(format: &Format, defender: &Player, blow: Blow) -> f64 {
    let rules = injury_rules(format);
    let injury = casualty_target(defender, rules);
    let Breaks { plain, helped } = breaks(format, defender, blow);
    let chance = plain * two_d6(injury - blow.blow) + (helped - plain) * two_d6(injury);
    chance * regenerated(defender, rules)
}

fn injury_points(player: &Player, modifier: i32) -> f64 {
    let [stun, knockout, casualty] = [PointsReason::Stun, PointsReason::Ko, PointsReason::Casualty]
        .map(|reason| f64::from(points_for(reason)));
    let stunty = i32::from(player.has(Skill::Stunty));
    let thick = i32::from(player.has(Skill::ThickSkull));
    let knocked_out = two_d6(8 - stunty + thick - modifier);
    let hurt = two_d6(10 - stunty - modifier);
    stun + knocked_out * (knockout - stun) + hurt * (casualty - knockout)
}

#[must_use]
pub fn knockdown_points(format: &Format, attacker: &Player, defender: &Player) -> f64 {
    let blow = blow_of(attacker, defender);
    let Breaks { plain, helped } = breaks(format, defender, blow);
    plain * injury_points(defender, blow.blow) + (helped - plain) * injury_points(defender, 0)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ArmourHit {
    pub breaks: f64,
    pub casualty: f64,
}

#[must_use]
pub fn armour_hit(format: &Format, defender: &Player, modifier: i32) -> ArmourHit {
    let rules = injury_rules(format);
    let modifier = if defender.has(Skill::IronHardSkin) {
        0
    } else {
        modifier
    };
    let breaks = two_d6(armour_of(defender) - modifier);
    ArmourHit {
        breaks,
        casualty: breaks * two_d6(casualty_target(defender, rules)) * regenerated(defender, rules),
    }
}

#[must_use]
pub fn injury_casualty_chance(format: &Format, player: &Player) -> f64 {
    let rules = injury_rules(format);
    two_d6(casualty_target(player, rules)) * regenerated(player, rules)
}

#[must_use]
pub fn fall_casualty_chance(format: &Format, player: &Player) -> f64 {
    two_d6(armour_of(player) - injury_rules(format).fall) * injury_casualty_chance(format, player)
}
