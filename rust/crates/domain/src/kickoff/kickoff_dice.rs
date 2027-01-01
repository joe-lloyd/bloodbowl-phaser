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

#[derive(Clone, Copy, Debug)]
struct TeamRoll {
    team: TeamId,
    roll: i32,
    modifier: i32,
}

impl TeamRoll {
    fn total(self) -> i32 {
        self.roll.saturating_add(self.modifier).min(6)
    }
}

fn roll_team(m: &mut Match, rule: &RollOffRule, team: TeamId) -> Flow<TeamRoll> {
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
    Ok(TeamRoll {
        team,
        roll,
        modifier,
    })
}

fn log_team_roll(m: &mut Match, rule: &RollOffRule, rolled: TeamRoll) -> Flow {
    let (roll, modifier, total) = (rolled.roll, rolled.modifier, rolled.total());
    let name = Arc::clone(&m.team(rolled.team)?.card.name);
    let capped = if roll.saturating_add(modifier) > total {
        ", a D6 never goes above 6"
    } else {
        ""
    };
    m.emit(Event::GameLog(format!(
        "{} — {name}: D6 {roll} + {modifier} = {total}{capped}",
        rule.label
    )))
}

pub(crate) fn roll_off(m: &mut Match, rule: &RollOffRule, sides: Sides) -> Flow<Vec<TeamId>> {
    let kicking = roll_team(m, rule, sides.kicking)?;
    let receiving = roll_team(m, rule, sides.receiving)?;
    dice_shown(m);
    log_team_roll(m, rule, kicking)?;
    log_team_roll(m, rule, receiving)?;
    let (kicking, receiving) = (kicking.total(), receiving.total());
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

#[derive(Clone, Debug)]
pub(crate) struct Draw {
    pub(crate) reason: String,
    pub(crate) team: Option<TeamId>,
    pub(crate) pool: Vec<PlayerId>,
    pub(crate) count: usize,
}

struct Slot {
    draw: usize,
    accepted: usize,
    roll: usize,
}

fn slots_of(draws: &[Draw]) -> Vec<Slot> {
    let of_draw = |(draw, drawn): (usize, &Draw)| {
        let sizes = (1..=drawn.pool.len()).rev().take(drawn.count);
        sizes.map(move |size| Slot {
            draw,
            accepted: D16.saturating_sub(D16.checked_rem(size).unwrap_or(0)),
            roll: 0,
        })
    };
    draws.iter().enumerate().flat_map(of_draw).collect()
}

fn roll_slots(m: &mut Match, draws: &[Draw], slots: &mut [Slot]) -> Flow<bool> {
    let mut is_settled = true;
    for slot in slots.iter_mut().filter(|slot| slot.roll == 0) {
        let Some(Draw { reason, team, .. }) = draws.get(slot.draw) else {
            continue;
        };
        let roll = usize::try_from(m.roll_d16(reason, *team)?).unwrap_or(1);
        if roll <= slot.accepted {
            slot.roll = roll;
        } else {
            is_settled = false;
        }
    }
    Ok(is_settled)
}

pub(crate) fn draw_players(m: &mut Match, draws: &[Draw]) -> Flow<Vec<Vec<PlayerId>>> {
    let mut slots = slots_of(draws);
    let mut is_settled = slots.is_empty();
    while !is_settled {
        is_settled = roll_slots(m, draws, &mut slots)?;
        if m.phase == Phase::Kickoff {
            dice_shown(m);
        }
    }
    let picks = draws.iter().enumerate().map(|(draw, Draw { pool, .. })| {
        let mut pool = pool.clone();
        let rolls = slots.iter().filter(|slot| slot.draw == draw);
        rolls
            .map(|slot| {
                let place = slot.roll.saturating_sub(1).checked_rem(pool.len());
                pool.remove(place.unwrap_or(0))
            })
            .collect()
    });
    Ok(picks.collect())
}

pub(crate) fn picks_which(m: &Match, event: &str, team: TeamId) -> Flow<String> {
    Ok(format!(
        "{event}: D16 picks which {} player",
        m.team(team)?.name()
    ))
}

pub(crate) fn random_pitch_players(
    m: &mut Match,
    teams: &[TeamId],
    event: &str,
) -> Flow<Vec<(TeamId, PlayerId)>> {
    let mut draws = Vec::new();
    for &team in teams {
        draws.push(Draw {
            reason: picks_which(m, event, team)?,
            team: Some(team),
            pool: on_pitch(m, team),
            count: 1,
        });
    }
    let picks = draw_players(m, &draws)?;
    let by_team = teams.iter().zip(picks);
    Ok(by_team
        .filter_map(|(&team, picked)| Some((team, *picked.first()?)))
        .collect())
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

pub(crate) fn stun_players(
    m: &mut Match,
    ctx: &mut ResolverContext,
    players: &[(TeamId, PlayerId)],
) -> Flow {
    for &(team, player) in players {
        place_prone_and_stunned(m, player)?;
        ctx.grant(team, format!("{} is Stunned", m.player(player)?.name()));
    }
    Ok(())
}

pub(crate) fn stun_a_loser(m: &mut Match, ctx: &mut ResolverContext, rule: &RollOffRule) -> Flow {
    let losers = roll_off(m, rule, ctx.sides)?;
    let stunned = random_pitch_players(m, &losers, rule.label)?;
    stun_players(m, ctx, &stunned)
}
