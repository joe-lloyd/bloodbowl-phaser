use alloc::{format, string::String, vec::Vec};

use crate::{
    events::{Announce, AnnouncementKind, CasualtyCause, Event, InjuryResult, LogEntry, LogEntryCategory},
    game::{Flow, Match},
    ids::PlayerId,
    inducements::{
        apothecary::{ApothecaryOffer, offer_apothecary},
        match_inducements::is_frog,
        regeneration::reroll_failed_regeneration,
        sawbones::{VariantCasualty, variant_casualty},
    },
    operations::{
        injury_parties::InjuryParties,
        injury_verdict::{
            CasualtyRecord, casualty_label, casualty_record_for, record_casualty, suffer_lasting_injury,
        },
    },
    rules::{
        injury_rules::player_injury_table,
        plague_ridden::{ConfirmKillArgs, confirm_kill, plague_ridden_applies},
        player_location::{PlayerDestination, move_player_to_box},
    },
    skills::{contexts::CasualtyContext, folds::fold_casualty},
    state::{
        questions::CasualtyRoll,
        words::Status,
    },
    variants::InjuryTable,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CasualtyOutcome {
    Result(InjuryResult),
    Rolled(CasualtyRecord),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Casualty {
    pub player: PlayerId,
    pub outcome: CasualtyOutcome,
    pub caused_by: Option<PlayerId>,
    pub cause: Option<CasualtyCause>,
}

fn kill_details(m: &Match, op: &Casualty) -> Flow<ConfirmKillArgs> {
    let victim = m.player(op.player)?;
    let killer = op.caused_by.and_then(|killer| m.find(killer));
    Ok(ConfirmKillArgs {
        victim: op.player,
        killer: op.caused_by,
        arms_plague_ridden: killer.is_some_and(|killer| plague_ridden_applies(killer, victim, op.cause)),
    })
}

fn regenerates(m: &mut Match, op: &Casualty) -> Flow<bool> {
    let Casualty { player, caused_by, cause, .. } = *op;
    let mut ctx = CasualtyContext {
        player,
        caused_by,
        cause,
        regenerated: false,
        regeneration_roll: None,
        triggers: Vec::new(),
    };
    fold_casualty(m, &InjuryParties { player, caused_by }.participants(), &mut ctx)?;
    m.announce(ctx.triggers)?;
    Ok(ctx.regenerated || reroll_failed_regeneration(m, player, ctx.regeneration_roll)?)
}

fn rulebook_roll(m: &Match, op: &Casualty, outcome: CasualtyRecord) -> Flow<Option<CasualtyRoll>> {
    let is_rulebook = player_injury_table(m, m.player(op.player)?) == InjuryTable::Standard;
    let lasting = outcome.lasting.map(|lasting| lasting.stat);
    Ok(is_rulebook.then_some(CasualtyRoll { grade: outcome.grade, lasting }))
}

pub fn casualty(m: &mut Match, op: Casualty) -> Flow {
    let player = op.player;
    if regenerates(m, &op)? {
        let text = format!("{} regenerates!", m.player(player)?.name());
        m.emit(Event::Notification(text))?;
        return move_player_to_box(m, player, PlayerDestination::Reserves);
    }
    let Some(outcome) = record_outcome(m, &op)? else {
        return Ok(());
    };
    let kill = if outcome.result == InjuryResult::Dead { Some(kill_details(m, &op)?) } else { None };
    let offer = ApothecaryOffer::Casualty { result: outcome.result, roll: rulebook_roll(m, &op, outcome)?, kill };
    if offer_apothecary(m, player, offer)? {
        return Ok(());
    }
    if let Some(lasting) = outcome.lasting {
        suffer_lasting_injury(m, player, lasting)?;
    }
    let destination = if kill.is_some() { PlayerDestination::Dead } else { PlayerDestination::Casualty };
    move_player_to_box(m, player, destination)?;
    kill.map_or(Ok(()), |kill| confirm_kill(m, kill))
}

fn record_outcome(m: &mut Match, op: &Casualty) -> Flow<Option<CasualtyRecord>> {
    let player = op.player;
    let (result, record) = match op.outcome {
        CasualtyOutcome::Result(result) => (result, None),
        CasualtyOutcome::Rolled(record) => (record.result, Some(record)),
    };
    let result = if is_frog(m, player) { InjuryResult::BadlyHurt } else { result };
    let first = casualty_record_for(result, record);
    let destination = match variant_casualty(m, player, first)? {
        VariantCasualty::Casualty(record) => {
            announce_casualty(m, player, &casualty_label(record.grade, record.lasting))?;
            record_casualty(m, player, record.grade)?;
            if record.result == InjuryResult::Dead {
                m.player_mut(player)?.status = Status::Dead;
            }
            return Ok(Some(record));
        }
        VariantCasualty::Ko => PlayerDestination::Ko,
        VariantCasualty::Reserves => PlayerDestination::Reserves,
    };
    move_player_to_box(m, player, destination)?;
    Ok(None)
}

fn announce_casualty(m: &mut Match, player: PlayerId, label: &str) -> Flow {
    let hurt = m.player(player)?;
    let (detail, team) = (format!("{}: {label}", hurt.name()), hurt.team);
    m.emit(Event::Notification(format!("Result: {label}")))?;
    let headline: String = "Casualty".into();
    m.emit(Event::Announce(Announce {
        kind: AnnouncementKind::Casualty,
        headline: headline.clone(),
        subtitle: Some(detail.clone()),
    }))?;
    m.emit(Event::LogEntry(LogEntry {
        category: LogEntryCategory::Action,
        headline,
        detail: Some(detail),
        roll: None,
        team: Some(team),
    }))
}
