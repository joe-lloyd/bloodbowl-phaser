use alloc::{format, string::String, sync::Arc, vec::Vec};

use crate::{
    events::{CasualtyCause, DriveEffectGranted, Event, PlayerMoved},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::inventory::inducement_count,
    kickoff::{
        ball_conditions::named_wide_zone,
        drive_effects::get_drive_effects,
        kickoff_events::{Sides, grant_effect},
        kickoff_shoves::{PitchMove, ShoveChainArgs, own_end_zone_step, shove_chain},
    },
    operations::{
        armour_operation::{Armour, armour},
        knock_down::{fall, knock_down_player},
    },
    reel::Beat,
    rules::surface_armour::{ArmourOccasion, surface_armour_modifier},
    square::Square,
    state::{
        inducements::Inducement,
        kick::KickoffOutcome,
        player::Player,
        words::{Phase, Status, WideZone},
    },
};

pub(crate) const TABLE_SHOWN_MS: u32 = 10_000;
const STEP_READ_MS: u32 = 900;
const D16: usize = 16;

pub(crate) struct ResolverContext {
    pub(crate) sides: Sides,
    pub(crate) outcome: KickoffOutcome,
}

impl ResolverContext {
    pub(crate) fn grant(&mut self, team: TeamId, effect: impl Into<String>) {
        grant_effect(&mut self.outcome, team, effect);
    }
}

pub(crate) type Resolver = fn(&mut Match, &mut ResolverContext) -> Flow;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum RollOffModifier {
    Nothing,
    Cheerleaders,
    AssistantCoaches,
    DedicatedFans,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum RollOffPick {
    Highest,
    Lowest,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct RollOffRule {
    pub(crate) label: &'static str,
    pub(crate) modifier: RollOffModifier,
    pub(crate) pick: RollOffPick,
    pub(crate) stakes: &'static str,
}

impl RollOffRule {
    pub(crate) const fn lowest(label: &'static str, stakes: &'static str) -> Self {
        Self {
            label,
            modifier: RollOffModifier::Nothing,
            pick: RollOffPick::Lowest,
            stakes,
        }
    }

    pub(crate) const fn highest(label: &'static str, stakes: &'static str) -> Self {
        Self {
            pick: RollOffPick::Highest,
            ..Self::lowest(label, stakes)
        }
    }

    pub(crate) const fn plus(self, modifier: RollOffModifier) -> Self {
        Self { modifier, ..self }
    }

    const fn modifier_name(&self) -> &'static str {
        match self.modifier {
            RollOffModifier::Nothing => "",
            RollOffModifier::Cheerleaders => "Cheerleaders",
            RollOffModifier::AssistantCoaches => "Assistant Coaches",
            RollOffModifier::DedicatedFans => "Dedicated Fans",
        }
    }
}

fn modifier_of(m: &Match, modifier: RollOffModifier, team: TeamId) -> Flow<i32> {
    let card = &m.team(team)?.card;
    Ok(match modifier {
        RollOffModifier::Nothing => 0,
        RollOffModifier::Cheerleaders => {
            card.cheerleaders + inducement_count(m, team, Inducement::TempAgencyCheerleader)
        }
        RollOffModifier::AssistantCoaches => {
            card.coaches + inducement_count(m, team, Inducement::PartTimeAssistantCoach)
        }
        RollOffModifier::DedicatedFans => card.dedicated_fans,
    })
}

pub(crate) fn on_pitch(m: &Match, team: TeamId) -> Vec<PlayerId> {
    m.squad(team)
        .filter(|player| player.at.is_some())
        .map(|player| player.id)
        .collect()
}

pub(crate) fn everyone_on_pitch(m: &Match, ctx: &ResolverContext) -> Vec<PlayerId> {
    ctx.sides
        .both()
        .into_iter()
        .flat_map(|team| on_pitch(m, team))
        .collect()
}

pub(crate) fn dice_shown(m: &mut Match) {
    m.beat(Beat::Dice {
        at_most: Some(TABLE_SHOWN_MS),
    });
    m.wait(STEP_READ_MS);
}

fn roll_team(m: &mut Match, rule: &RollOffRule, team: TeamId) -> Flow<i32> {
    let modifier = modifier_of(m, rule.modifier, team)?;
    let name = Arc::clone(&m.team(team)?.card.name);
    let RollOffRule { label, stakes, .. } = rule;
    let adds = if modifier > 0 {
        format!(" + {modifier} {}", rule.modifier_name())
    } else {
        String::new()
    };
    let roll = m.roll_d6(
        &format!("{label}: D6{adds} for {name}, {stakes}"),
        Some(team),
    )?;
    dice_shown(m);
    let sum = roll.saturating_add(modifier);
    let total = sum.min(6);
    let capped = if sum > total {
        ", a D6 never goes above 6"
    } else {
        ""
    };
    m.emit(Event::GameLog(format!(
        "{label} — {name}: D6 {roll} + {modifier} = {total}{capped}"
    )))?;
    Ok(total)
}

pub(crate) fn roll_off(m: &mut Match, rule: &RollOffRule, sides: Sides) -> Flow<Vec<TeamId>> {
    let kicking = roll_team(m, rule, sides.kicking)?;
    let receiving = roll_team(m, rule, sides.receiving)?;
    if kicking == receiving {
        return Ok(sides.both().to_vec());
    }
    let is_kicking_picked = (kicking > receiving) == (rule.pick == RollOffPick::Highest);
    Ok(Vec::from([if is_kicking_picked {
        sides.kicking
    } else {
        sides.receiving
    }]))
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct D16Pick<'a> {
    pub(crate) reason: &'a str,
    pub(crate) team: Option<TeamId>,
}

pub(crate) fn pick_on_d16(
    m: &mut Match,
    pool: &[PlayerId],
    pick: D16Pick,
) -> Flow<Option<PlayerId>> {
    if pool.is_empty() {
        return Ok(None);
    }
    let accepted = D16
        .checked_rem(pool.len())
        .map_or(0, |rest| D16.saturating_sub(rest));
    loop {
        let roll = usize::try_from(m.roll_d16(pick.reason, pick.team)?).unwrap_or(0);
        if m.phase == Phase::Kickoff {
            dice_shown(m);
        }
        if roll <= accepted || accepted == 0 {
            return Ok(pool.iter().copied().cycle().nth(roll.saturating_sub(1)));
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct RandomPlayers<'a> {
    pub(crate) reason: &'a str,
    pub(crate) team: TeamId,
    pub(crate) count: i32,
}

pub(crate) fn random_players(
    m: &mut Match,
    from: Vec<PlayerId>,
    args: RandomPlayers,
) -> Flow<Vec<PlayerId>> {
    let RandomPlayers {
        reason,
        team,
        count,
    } = args;
    let mut pool = from;
    let mut picked = Vec::new();
    for _ in 0..count {
        let Some(player) = pick_on_d16(
            m,
            &pool,
            D16Pick {
                reason,
                team: Some(team),
            },
        )?
        else {
            break;
        };
        pool.retain(|other| *other != player);
        picked.push(player);
    }
    Ok(picked)
}

pub(crate) fn picks_which(m: &Match, event: &str, team: TeamId) -> Flow<String> {
    Ok(format!(
        "{event}: D16 picks which {} player",
        m.team(team)?.name()
    ))
}

pub(crate) fn random_pitch_player(
    m: &mut Match,
    team: TeamId,
    event: &str,
) -> Flow<Option<PlayerId>> {
    let reason = picks_which(m, event, team)?;
    let pool = on_pitch(m, team);
    pick_on_d16(
        m,
        &pool,
        D16Pick {
            reason: &reason,
            team: Some(team),
        },
    )
}

pub(crate) fn place_prone_and_stunned(m: &mut Match, player: PlayerId) -> Flow {
    fall(m, player, Status::Stunned)?;
    m.emit_status(player)
}

pub(crate) fn place_prone(m: &mut Match, player: PlayerId) -> Flow {
    if !m.player(player)?.is(Status::Active) {
        return Ok(());
    }
    m.player_mut(player)?.status = Status::Prone;
    m.emit_status(player)
}

pub(crate) fn special_armour(m: &mut Match, player: PlayerId, total_modifier: i32) -> Flow {
    let surface = surface_armour_modifier(&m.format.rules.armour, ArmourOccasion::KnockedDown);
    let hit = Armour {
        player,
        caused_by: None,
        fall: None,
        cause: CasualtyCause::Special,
        armour_modifier: total_modifier.saturating_sub(surface),
    };
    m.run_to_rest(move |m| armour(m, hit))
}

pub(crate) fn knock_down_with_armour(m: &mut Match, player: PlayerId, total_modifier: i32) -> Flow {
    if m.player(player)?.is(Status::Active) {
        knock_down_player(m, player)?;
    }
    special_armour(m, player, total_modifier)
}

pub(crate) fn move_players(m: &mut Match, moves: &[PitchMove]) -> Flow {
    for &PitchMove { player, to } in moves {
        step_to(m, player, to)?;
    }
    Ok(())
}

pub(crate) fn step_to(m: &mut Match, player: PlayerId, to: Square) -> Flow {
    let Some(from) = m.player(player)?.at else {
        return Ok(());
    };
    m.player_mut(player)?.at = Some(to);
    let path = Vec::from([to]);
    m.emit(Event::PlayerMoved(PlayerMoved::along(
        player,
        (from, to),
        path,
    )))
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct LoggedEffect<'a> {
    pub(crate) team: TeamId,
    pub(crate) effect: &'a str,
    pub(crate) detail: &'a str,
}

pub(crate) fn tell_drive_effect(m: &mut Match, granted: LoggedEffect) -> Flow {
    let LoggedEffect {
        team,
        effect,
        detail,
    } = granted;
    m.emit(Event::DriveEffectGranted(DriveEffectGranted {
        team,
        effect: effect.into(),
        detail: detail.into(),
    }))
}

pub(crate) fn grant_drive_reroll(m: &mut Match, ctx: &mut ResolverContext, team: TeamId) -> Flow {
    get_drive_effects(m).free_rerolls.add(team, 1);
    ctx.grant(team, "gains a free team re-roll for this drive");
    tell_drive_effect(
        m,
        LoggedEffect {
            team,
            effect: "free-reroll",
            detail: "one free team re-roll for this drive",
        },
    )
}

pub(crate) fn note_both_teams(ctx: &mut ResolverContext, effect: &str) {
    for team in ctx.sides.both() {
        ctx.grant(team, effect);
    }
}

pub(crate) fn note_turn_markers(ctx: &mut ResolverContext, delta: i32) {
    let note = if delta < 0 {
        "turn marker moves back one"
    } else {
        "turn marker moves forward one"
    };
    note_both_teams(ctx, note);
}

pub(crate) fn reroll_for_only_winner(
    m: &mut Match,
    ctx: &mut ResolverContext,
    rule: &RollOffRule,
) -> Flow {
    match roll_off(m, rule, ctx.sides)?.as_slice() {
        &[winner] => grant_drive_reroll(m, ctx, winner),
        _ => Ok(()),
    }
}

pub(crate) fn random_wide_zone(m: &mut Match, event: &str) -> Flow<WideZone> {
    let roll = m.roll_d6(
        &format!("{event}: D6 picks a Wide Zone, 1-3 top, 4-6 bottom"),
        None,
    )?;
    dice_shown(m);
    Ok(if roll <= 3 {
        WideZone::Top
    } else {
        WideZone::Bottom
    })
}

pub(crate) fn players_in_wide_zone(
    m: &Match,
    ctx: &ResolverContext,
    zone: WideZone,
) -> Vec<PlayerId> {
    let is_in_zone =
        |player: &&Player| player.at.and_then(|at| named_wide_zone(&m.format, at)) == Some(zone);
    everyone_on_pitch(m, ctx)
        .into_iter()
        .filter_map(|player| m.find(player))
        .filter(is_in_zone)
        .map(|player| player.id)
        .collect()
}

pub(crate) fn shove_back(m: &mut Match, ctx: &ResolverContext, player: PlayerId) -> Flow<bool> {
    let shoved = m.player(player)?;
    let Some(from) = shoved.at else {
        return Ok(false);
    };
    let back = own_end_zone_step(shoved.team);
    let start = from.plus(back);
    let players = everyone_on_pitch(m, ctx);
    let Some(mut moves) = shove_chain(
        m,
        ShoveChainArgs {
            players: &players,
            start,
            back,
        },
    ) else {
        return Ok(false);
    };
    moves.push(PitchMove { player, to: start });
    move_players(m, &moves)?;
    Ok(true)
}

type StunnedLoser = (RollOffRule, &'static str);

pub(crate) fn stun_a_loser(
    m: &mut Match,
    ctx: &mut ResolverContext,
    (rule, by): StunnedLoser,
) -> Flow {
    for team in roll_off(m, &rule, ctx.sides)? {
        let Some(player) = random_pitch_player(m, team, rule.label)? else {
            continue;
        };
        place_prone_and_stunned(m, player)?;
        ctx.grant(
            team,
            format!(
                "{} is Placed Prone and Stunned by {by}",
                m.player(player)?.name()
            ),
        );
    }
    Ok(())
}
