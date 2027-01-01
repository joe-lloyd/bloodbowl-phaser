use alloc::{
    format,
    string::{String, ToString},
    sync::Arc,
    vec::Vec,
};

use crate::{
    controllers::foul_controller::analyze_foul,
    events::{CasualtyCause, Event, FoulKick, RerollUsed, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    inducements::match_inducements::{
        OfferMeasureArgs, holds_measure, offer_measure, spend_measure, under_scrutiny,
    },
    json::Json,
    kickoff::drive_effects::effective_av,
    operations::{
        armour_operation::{
            AnnounceArmourArgs, ArmourRoll, announce_armour, armour_broken, fold_armour_roll,
        },
        foul_retribution::{rock_from_the_crowd, sand_stops_foul},
        injury_operation::{Injury, injury},
        lend_assists::{LendAssistsArgs, lend_assists},
        send_off_operation::{SendOff, send_off},
    },
    rolls::{ArmourCheck, TwoDice},
    skill::Skill,
    skills::contexts::ArmourBreakContext,
    square::Square,
    state::{
        inducements::Measure,
        player::{Card, Player},
        questions::{Answer, AssistAction, FoulAssistsQuestion, Question, RerollSource},
        words::{Action, Status},
    },
    validators::{
        assist_validator::{AssistContact, contact_assist_triggers},
        cross_assists::lent_count,
    },
};

const ASSISTS_READ_MS: u32 = 1_000;
const ARMOUR_READ_MS: u32 = 800;
const FOUL_READ_MS: u32 = 1_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Foul {
    pub fouler: PlayerId,
    pub target: Square,
}

#[derive(Clone, Copy)]
struct Pair {
    fouler: PlayerId,
    target: PlayerId,
}

#[derive(Clone, Copy)]
struct Helped {
    modifier: i32,
    has_no_assists: bool,
}

#[derive(Clone, Copy)]
struct ArmourOutcome {
    dice: TwoDice,
    broken: bool,
    is_dirty_on_armour: bool,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Grudge {
    Protects,
    None,
}

fn use_grudge_match(m: &mut Match, fouler: PlayerId) -> Flow<Grudge> {
    let active = m
        .active
        .as_ref()
        .filter(|active| active.player == fouler && active.action == Some(Action::Foul));
    let Some(is_declared) = active.map(|active| active.grudge_match == Some(true)) else {
        return Ok(Grudge::None);
    };
    let player = m.player(fouler)?;
    let team = player.team;
    let measure = Measure::GrudgeMatch;
    let does_protect = if is_declared {
        spend_measure(m, team, measure)?
    } else if holds_measure(m, team, measure) {
        let prompt = format!(
            "Use Grudge Match? {} cannot be Sent-off for this Foul.",
            player.name()
        );
        offer_measure(
            m,
            OfferMeasureArgs {
                team,
                player: fouler,
                measure,
                prompt,
            },
        )?
    } else {
        false
    };
    Ok(if does_protect {
        Grudge::Protects
    } else {
        Grudge::None
    })
}

fn foul_players<'a>(m: &'a Match, fouler: &Player) -> Vec<&'a Player> {
    m.squad(fouler.team)
        .chain(m.opponents_of(fouler.team))
        .collect()
}

fn count(helpers: usize) -> i32 {
    i32::try_from(helpers).unwrap_or(i32::MAX)
}

fn signed(modifier: i32) -> String {
    if modifier >= 0 {
        String::from("+") + &modifier.to_string()
    } else {
        modifier.to_string()
    }
}

fn asked_assists(m: &mut Match, question: FoulAssistsQuestion) -> Flow<i32> {
    if question.available == 0 {
        return Ok(0);
    }
    let available = question.available;
    match m.ask(Question::FoulAssists(question))? {
        Answer::FoulAssists(chosen) => Ok(chosen),
        Answer::Reroll { .. }
        | Answer::Accept(_)
        | Answer::Bite(_)
        | Answer::Interceptor(_)
        | Answer::Inducement(_)
        | Answer::ReserveMove(_)
        | Answer::CrossAssist(_) => Ok(available),
    }
}

fn beside_the_foul(m: &mut Match, pair: Pair) -> Flow<(i32, i32)> {
    let (fouling, fouled) = (m.player(pair.fouler)?, m.player(pair.target)?);
    let players = foul_players(m, fouling);
    let analysis = analyze_foul(fouling, fouled, &players);
    let triggers = contact_assist_triggers(AssistContact {
        attacker: fouling,
        defender: fouled,
        all_players: &players,
        action: AssistAction::Foul,
        active_team: None,
    });
    m.announce(triggers)?;
    Ok((
        count(analysis.offensive_assists.len()),
        count(analysis.defensive_assists.len()),
    ))
}

fn count_assists(m: &mut Match, pair: Pair) -> Flow<Helped> {
    let Pair { fouler, target } = pair;
    let (available, defensive) = beside_the_foul(m, pair)?;
    let chooser = m.player(fouler)?.team;
    let chosen = asked_assists(
        m,
        FoulAssistsQuestion {
            player: fouler,
            target,
            chooser,
            available,
            defensive,
        },
    )?;
    let active_team = m.active_team;
    let contact = LendAssistsArgs {
        attacker: fouler,
        defender: target,
        action: AssistAction::Foul,
        active_team,
    };
    let lent = lend_assists(m, contact)?;
    let offensive = chosen.saturating_add(count(lent.attacker.len()));
    let defended = defensive.saturating_add(count(lent.defender.len()));
    let modifier = offensive.saturating_sub(defended);
    let shown = signed(modifier);
    let text = format!("Assists: +{offensive} Offensive, -{defended} Defensive. Mod: {shown}");
    m.emit(Event::Notification(text))?;
    m.wait(ASSISTS_READ_MS);
    let has_no_assists = available == 0 && defensive == 0 && lent_count(&lent) == 0;
    Ok(Helped {
        modifier,
        has_no_assists,
    })
}

fn foul_armour_roll(target: &Card) -> String {
    format!("Foul Armour Roll ({})", target.name)
}

fn roll_armour(m: &mut Match, target: PlayerId, modifier: i32) -> Flow<TwoDice> {
    let fouled = m.player(target)?;
    let (card, armour, team) = (
        Arc::clone(&fouled.card),
        effective_av(m, fouled),
        fouled.team,
    );
    let roll_type = foul_armour_roll(&card);
    let check = ArmourCheck {
        armour,
        player: Some(&card.name),
        team: Some(team),
        modifier,
        roll_type: Some(&roll_type),
    };
    Ok(m.roll_armour_check(check)?.1)
}

fn whole_list(dice: TwoDice) -> Json {
    Json::List(
        [dice.first, dice.second]
            .map(|die| Json::Whole(die.into()))
            .into(),
    )
}

fn announce_skill(m: &mut Match, fouler: PlayerId, (skill, effect): (Skill, &str)) -> Flow {
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        fouler, skill, effect,
    )))
}

fn lone_fouler_reroll(
    m: &mut Match,
    pair: Pair,
    (before, modifier): (TwoDice, i32),
) -> Flow<TwoDice> {
    let player = pair.fouler;
    announce_skill(
        m,
        player,
        (
            Skill::LoneFouler,
            "Lone Fouler: re-roll the failed Armour Roll",
        ),
    )?;
    let after = roll_armour(m, pair.target, modifier)?;
    m.emit(Event::RerollUsed(RerollUsed {
        player,
        source: RerollSource::Skill,
        roll_kind: "armour".into(),
        skill: Some(Skill::LoneFouler.word().into()),
        before: whole_list(before),
        after: whole_list(after),
    }))?;
    Ok(after)
}

fn break_armour(m: &mut Match, pair: Pair, helped: Helped) -> Flow<ArmourOutcome> {
    let first = roll_armour(m, pair.target, helped.modifier)?;
    let roll = ArmourRoll {
        armour_modifier: helped.modifier,
        surface_modifier: m.format.rules.armour.foul,
        ..ArmourRoll::of(pair.target, first.total())
    };
    let ctx = fold_armour_roll(m, &[pair.target], roll)?;
    let is_lone_fouler = helped.has_no_assists && m.player(pair.fouler)?.has(Skill::LoneFouler);
    let dice = if is_lone_fouler && !armour_broken(m, &ctx, first.total()) {
        lone_fouler_reroll(m, pair, (first, helped.modifier))?
    } else {
        first
    };
    let outcome = dirty_player_on_armour(m, pair.fouler, (&ctx, dice))?;
    announce_foul_armour(m, pair.target, (&ctx, outcome))?;
    Ok(outcome)
}

fn dirty_player_on_armour(
    m: &mut Match,
    fouler: PlayerId,
    (ctx, dice): (&ArmourBreakContext, TwoDice),
) -> Flow<ArmourOutcome> {
    let total = dice.total();
    let broken = armour_broken(m, ctx, total);
    let is_dirty_on_armour = !broken
        && !ctx.modifiers_locked
        && m.player(fouler)?.has(Skill::DirtyPlayer)
        && armour_broken(m, ctx, total.saturating_add(1));
    if is_dirty_on_armour {
        announce_skill(
            m,
            fouler,
            (Skill::DirtyPlayer, "Dirty Player: +1 to the Armour Roll"),
        )?;
    }
    Ok(ArmourOutcome {
        dice,
        broken: broken || is_dirty_on_armour,
        is_dirty_on_armour,
    })
}

fn announce_foul_armour(
    m: &mut Match,
    target: PlayerId,
    (ctx, outcome): (&ArmourBreakContext, ArmourOutcome),
) -> Flow {
    let ArmourOutcome {
        dice,
        broken,
        is_dirty_on_armour,
    } = outcome;
    let fouled = m.player(target)?;
    let (roll_type, dice_team) = (foul_armour_roll(&fouled.card), fouled.team);
    let roll = dice.total() + ctx.armour_modifier + i32::from(is_dirty_on_armour);
    announce_armour(
        m,
        AnnounceArmourArgs {
            player: target,
            roll,
            broken,
            roll_type: &roll_type,
            dice_team,
        },
    )
}

fn injure(m: &mut Match, pair: Pair, armour: ArmourOutcome) -> Flow<bool> {
    let Pair { fouler, target } = pair;
    m.emit(Event::Notification("ARMOUR BROKEN!".into()))?;
    m.wait(ARMOUR_READ_MS);
    let fouled = m.player(target)?;
    let (card, team) = (Arc::clone(&fouled.card), fouled.team);
    let roll_type = format!("Injury Roll ({})", card.name);
    let dice = m.roll_injury(Some(&card.name), Some(team), Some(&roll_type))?;
    let is_dirty_on_injury =
        !armour.is_dirty_on_armour && m.player(fouler)?.has(Skill::DirtyPlayer);
    if is_dirty_on_injury {
        announce_skill(
            m,
            fouler,
            (Skill::DirtyPlayer, "Dirty Player: +1 to the Injury Roll"),
        )?;
    }
    let hurt = Injury {
        roll: Some(dice.total()),
        modifier: i32::from(is_dirty_on_injury),
        caused_by: Some(fouler),
        cause: Some(CasualtyCause::Foul),
        ..Injury::of(target)
    };
    m.run_to_rest(move |m| injury(m, hurt))?;
    Ok(dice.first == dice.second)
}

#[derive(Clone, Copy)]
struct Seen {
    spotted: bool,
    broken: bool,
    is_natural_double: bool,
    grudge: Grudge,
}

fn referee_spots(m: &mut Match, fouler: PlayerId, seen: Seen) -> Flow<bool> {
    let Seen {
        mut spotted,
        broken,
        is_natural_double,
        grudge,
    } = seen;
    let player = m.player(fouler)?;
    let (card, team, is_sneaky) = (
        Arc::clone(&player.card),
        player.team,
        player.has(Skill::SneakyGit),
    );
    if spotted && !broken && is_natural_double && is_sneaky {
        spotted = false;
        announce_skill(
            m,
            fouler,
            (
                Skill::SneakyGit,
                "Sneaky Git: not Sent-off on an unbroken double",
            ),
        )?;
    }
    if broken && under_scrutiny(m, team) {
        spotted = true;
        m.emit(Event::GameLog(format!(
            "Under Scrutiny: the referee saw {} break the armour",
            card.name
        )))?;
    }
    if spotted && grudge == Grudge::Protects {
        spotted = false;
        m.emit(Event::GameLog(format!(
            "Grudge Match: {} cannot be Sent-off for this Foul",
            card.name
        )))?;
    }
    Ok(spotted)
}

fn finish_foul(m: &mut Match, fouler: PlayerId) -> Flow {
    m.commit_action(fouler)?;
    if m.player(fouler)?.has(Skill::QuickFoul) {
        return announce_skill(
            m,
            fouler,
            (
                Skill::QuickFoul,
                "Quick Foul: the activation continues after the Foul",
            ),
        );
    }
    m.add(move |m| {
        if m.active_as(fouler).is_some() {
            return m.finish_activation(fouler);
        }
        Ok(())
    })
}

fn foulable_target(m: &mut Match, op: Foul) -> Flow<Option<PlayerId>> {
    let Some((target, is_down)) = m.player_at(op.target).map(|target| {
        (
            target.id,
            target.is(Status::Prone) || target.is(Status::Stunned),
        )
    }) else {
        m.emit(Event::Notification("Foul target missing!".into()))?;
        return Ok(None);
    };
    if !is_down {
        m.emit(Event::Notification(
            "Target must be Prone or Stunned!".into(),
        ))?;
    }
    Ok(is_down.then_some(target))
}

pub fn foul(m: &mut Match, op: Foul) -> Flow {
    let fouler = op.fouler;
    let Some(target) = foulable_target(m, op)? else {
        return Ok(());
    };
    let text = format!(
        "{} is fouling {}!",
        m.player(fouler)?.name(),
        m.player(target)?.name()
    );
    m.emit(Event::Notification(text))?;
    m.let_caller_finish()?;
    let grudge = use_grudge_match(m, fouler)?;
    let helped = count_assists(m, Pair { fouler, target })?;
    if sand_stops_foul(m, fouler, target)? {
        return Ok(());
    }
    show_kick(m, Pair { fouler, target });
    resolve_foul(m, Pair { fouler, target }, (grudge, helped))
}

fn show_kick(m: &mut Match, Pair { fouler, target }: Pair) {
    let presentation = format!("foul-kick-{}-{}", m.presentations, fouler.place());
    let kick = FoulKick {
        player: fouler,
        target,
        presentation: presentation.clone(),
    };
    m.show_only(Event::FoulKick(kick), presentation);
}

fn resolve_foul(m: &mut Match, pair: Pair, (grudge, helped): (Grudge, Helped)) -> Flow {
    let Pair { fouler, target } = pair;
    let armour = break_armour(m, pair, helped)?;
    let ArmourOutcome { dice, broken, .. } = armour;
    let is_natural_double = dice.first == dice.second;
    let is_injury_double = if broken {
        injure(m, pair, armour)?
    } else {
        hold_armour(m)?
    };
    m.wait(FOUL_READ_MS);
    let seen = Seen {
        spotted: is_natural_double || is_injury_double,
        broken,
        is_natural_double,
        grudge,
    };
    let is_spotted = m.format.rules.has_referee && referee_spots(m, fouler, seen)?;
    rock_from_the_crowd(m, fouler, target)?;
    if is_spotted {
        m.add_next(move |m| {
            send_off(
                m,
                SendOff {
                    player: fouler,
                    reason: "Player Sent Off for Fouling",
                },
            )
        })?;
    }
    finish_foul(m, fouler)
}

fn hold_armour(m: &mut Match) -> Flow<bool> {
    m.emit(Event::Notification("Armour Holds.".into()))?;
    Ok(false)
}
