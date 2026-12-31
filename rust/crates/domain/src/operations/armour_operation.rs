use alloc::{format, vec::Vec};

use crate::{
    events::{ArmorRolled, CasualtyCause, Event, SkillTriggered},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    kickoff::drive_effects::effective_av,
    operations::injury_operation::{Injury, injury},
    rules::surface_armour::{ArmourOccasion, surface_armour_modifier, surface_stacks_with},
    skill::Skill,
    skills::{
        contexts::{ArmourBreakContext, MightyBlow},
        folds::{Involved, adjacent_standing_of, fold_armour_break, gather_participants},
    },
    square::Square,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ArmourFall {
    Dodge { vacated_square: Square },
    Rush,
    Barricade,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ArmourRolling {
    Rolled,
    Skipped,
}

#[derive(Clone, Copy, Debug)]
pub struct ArmourRoll {
    pub player: PlayerId,
    pub caused_by: Option<PlayerId>,
    pub cause: Option<CasualtyCause>,
    pub vacated_square: Option<Square>,
    pub knocked_down: bool,
    pub roll: i32,
    pub armour_modifier: i32,
    pub surface_modifier: i32,
    pub rolling: ArmourRolling,
}

impl ArmourRoll {
    #[must_use]
    pub const fn of(player: PlayerId, roll: i32) -> Self {
        Self {
            player,
            caused_by: None,
            cause: None,
            vacated_square: None,
            knocked_down: false,
            roll,
            armour_modifier: 0,
            surface_modifier: 0,
            rolling: ArmourRolling::Rolled,
        }
    }
}

pub fn fold_armour_roll(
    m: &mut Match,
    participants: &[PlayerId],
    roll: ArmourRoll,
) -> Flow<ArmourBreakContext> {
    let armour = effective_av(m, m.player(roll.player)?);
    let mut ctx = ArmourBreakContext {
        player: roll.player,
        caused_by: roll.caused_by,
        cause: roll.cause,
        vacated_square: roll.vacated_square,
        knocked_down: roll.knocked_down,
        roll: roll.roll,
        armour_modifier: roll.armour_modifier,
        injury_modifier: 0,
        forced_break: false,
        mighty_blow: None,
        modifiers_locked: false,
        broken: roll.roll >= armour,
        triggers: Vec::new(),
    };
    fold_armour_break(m, participants, &mut ctx)?;
    if surface_stacks_with(
        ctx.triggers
            .iter()
            .filter_map(|trigger| Skill::from_word(&trigger.skill)),
    ) {
        ctx.armour_modifier = ctx.armour_modifier.saturating_add(roll.surface_modifier);
    }
    let armour = effective_av(m, m.player(roll.player)?);
    if let Some(blow) = ctx.mighty_blow {
        place_mighty_blow(&mut ctx, blow, shortfall(roll, armour));
    }
    m.announce(ctx.triggers.clone())?;
    Ok(ctx)
}

fn shortfall(roll: ArmourRoll, armour: i32) -> Option<i32> {
    (roll.rolling == ArmourRolling::Rolled).then(|| armour.saturating_sub(roll.roll))
}

fn place_mighty_blow(ctx: &mut ArmourBreakContext, blow: MightyBlow, shortfall: Option<i32>) {
    let MightyBlow { player, bonus } = blow;
    let missing = shortfall.map(|shortfall| shortfall.saturating_sub(ctx.armour_modifier));
    let would_flip =
        !ctx.forced_break && missing.is_some_and(|missing| missing > 0 && missing <= bonus);
    let on_armour = would_flip && !ctx.modifiers_locked;
    if would_flip && ctx.modifiers_locked {
        let effect = "Iron Hard Skin: armour roll modifiers cancelled";
        ctx.triggers
            .push(SkillTriggered::of(ctx.player, Skill::IronHardSkin, effect));
    }
    let effect = if on_armour {
        ctx.armour_modifier = ctx.armour_modifier.saturating_add(bonus);
        format!("Mighty Blow: +{bonus} to the armour roll")
    } else {
        ctx.injury_modifier = ctx.injury_modifier.saturating_add(bonus);
        let does_hold = !ctx.forced_break && missing.is_some_and(|missing| missing > 0);
        if does_hold {
            return;
        }
        format!("Mighty Blow: +{bonus} saved for the injury roll")
    };
    ctx.triggers
        .push(SkillTriggered::of(player, Skill::MightyBlow, effect));
}

#[must_use]
pub fn armour_broken(m: &Match, ctx: &ArmourBreakContext, roll: i32) -> bool {
    let armour = m.find(ctx.player).map(|player| effective_av(m, player));
    ctx.forced_break
        || armour.is_some_and(|armour| roll.saturating_add(ctx.armour_modifier) >= armour)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Armour {
    pub player: PlayerId,
    pub caused_by: Option<PlayerId>,
    pub fall: Option<ArmourFall>,
    pub cause: CasualtyCause,
    pub armour_modifier: i32,
}

impl Armour {
    #[must_use]
    pub const fn of(player: PlayerId) -> Self {
        Self {
            player,
            caused_by: None,
            fall: None,
            cause: CasualtyCause::Block,
            armour_modifier: 0,
        }
    }

    #[must_use]
    pub const fn by(player: PlayerId, caused_by: PlayerId) -> Self {
        Self {
            caused_by: Some(caused_by),
            ..Self::of(player)
        }
    }

    const fn vacated_square(&self) -> Option<Square> {
        match self.fall {
            Some(ArmourFall::Dodge { vacated_square }) => Some(vacated_square),
            Some(ArmourFall::Rush | ArmourFall::Barricade) | None => None,
        }
    }

    const fn casualty_cause(&self) -> CasualtyCause {
        if self.vacated_square().is_some() {
            CasualtyCause::Dodge
        } else {
            self.cause
        }
    }

    const fn occasion(&self) -> ArmourOccasion {
        if self.fall.is_some() {
            ArmourOccasion::FailedDodgeOrRush
        } else {
            ArmourOccasion::KnockedDown
        }
    }
}

fn roll_total(m: &mut Match, op: &Armour) -> Flow<i32> {
    let hit = m.player(op.player)?;
    let (name, armour, team) = (hit.card.name.clone(), hit.stats.av, hit.team);
    m.emit(Event::Notification(format!(
        "Armour Roll for {name} (AV {armour}+)"
    )))?;
    m.roll_2d6(&format!("Armour Roll ({name})"), Some(team))
}

fn armour_participants(m: &Match, op: &Armour) -> Flow<Vec<PlayerId>> {
    let hit = m.player(op.player)?;
    let opponents: Vec<PlayerId> = m.opponents_of(hit.team).map(|player| player.id).collect();
    let squares = hit.at.into_iter().chain(op.vacated_square());
    let nearby: Vec<PlayerId> = squares
        .flat_map(|at| adjacent_standing_of(m, at, &opponents))
        .collect();
    let actor = op.caused_by.unwrap_or(op.player);
    Ok(gather_participants(
        m,
        Involved {
            actor,
            target: op.caused_by.map(|_| op.player),
            others: &nearby,
        },
    ))
}

fn armour_roll(m: &Match, op: &Armour, roll: i32) -> Flow<ArmourRoll> {
    let is_skipped = m.player(op.player)?.has(Skill::BallAndChain);
    Ok(ArmourRoll {
        caused_by: op.caused_by,
        cause: Some(op.casualty_cause()),
        vacated_square: op.vacated_square(),
        knocked_down: true,
        armour_modifier: op.armour_modifier,
        surface_modifier: surface_armour_modifier(&m.format.rules.armour, op.occasion()),
        rolling: if is_skipped {
            ArmourRolling::Skipped
        } else {
            ArmourRolling::Rolled
        },
        ..ArmourRoll::of(op.player, roll)
    })
}

#[derive(Clone, Copy, Debug)]
pub struct AnnounceArmourArgs<'a> {
    pub player: PlayerId,
    pub roll: i32,
    pub broken: bool,
    pub roll_type: &'a str,
    pub dice_team: TeamId,
}

pub fn announce_armour(m: &mut Match, args: AnnounceArmourArgs) -> Flow {
    let armor = effective_av(m, m.player(args.player)?);
    m.emit(Event::ArmorRolled(ArmorRolled {
        player: args.player,
        roll: args.roll,
        armor,
        broken: args.broken,
        roll_type: args.roll_type.into(),
        dice_team: Some(args.dice_team),
    }))
}

pub fn armour(m: &mut Match, op: Armour) -> Flow {
    m.let_caller_finish()?;
    m.wait_for_board();
    let hit = m.player(op.player)?;
    if hit.has(Skill::BallAndChain) {
        let roll = armour_roll(m, &op, 0)?;
        let ctx = fold_armour_roll(m, &armour_participants(m, &op)?, roll)?;
        let hurt = Injury {
            stunned_is_knocked_out: true,
            ..hurt_by(&op, &ctx)
        };
        return m.add_next(move |m| injury(m, hurt));
    }
    let (roll_type, dice_team) = (format!("Armour Roll ({})", hit.name()), hit.team);
    let total = roll_total(m, &op)?;
    let roll = armour_roll(m, &op, total)?;
    let ctx = fold_armour_roll(m, &armour_participants(m, &op)?, roll)?;
    let broken = armour_broken(m, &ctx, total);
    let rolled = total.saturating_add(ctx.armour_modifier);
    announce_armour(
        m,
        AnnounceArmourArgs {
            player: op.player,
            roll: rolled,
            broken,
            roll_type: &roll_type,
            dice_team,
        },
    )?;
    if !broken {
        return m.emit(Event::Notification("Armour Holds.".into()));
    }
    m.emit(Event::Notification("ARMOUR BROKEN!".into()))?;
    let hurt = hurt_by(&op, &ctx);
    m.add_next(move |m| injury(m, hurt))
}

const fn hurt_by(op: &Armour, ctx: &ArmourBreakContext) -> Injury {
    Injury {
        modifier: ctx.injury_modifier,
        caused_by: op.caused_by,
        cause: Some(op.casualty_cause()),
        ..Injury::of(op.player)
    }
}
