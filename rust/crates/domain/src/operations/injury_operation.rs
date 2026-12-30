use alloc::{format, vec::Vec};

use crate::{
    events::{CasualtyCause, Event, InjuryResult, InjuryRolled},
    game::{Flow, Match},
    ids::PlayerId,
    inducements::{
        apothecary::{ApothecaryOffer, offer_apothecary},
        match_inducements::is_frog,
    },
    kickoff::drive_hazards::knocked_out_box,
    operations::{
        casualty_operation::{Casualty, CasualtyOutcome, casualty},
        injury_parties::InjuryParties,
        injury_verdict::{
            Blame, CasualtyRecord, InjuryVerdict, casualty_record_for, inflict_casualty,
            injury_verdict, record_serious_knockout,
        },
    },
    rules::{
        injury_rules::injury_table_for,
        injury_tables::{InjuryBand, InjuryTableKind, Knockout, injury_band, lowest_ko},
        player_location::{PlayerDestination, move_player_to_box},
    },
    skills::{contexts::InjuryRollContext, folds::fold_injury_roll},
    state::{questions::Location, words::Status},
};

#[derive(Clone, Copy, Debug)]
pub struct ResolveInjuryRollArgs {
    pub player: PlayerId,
    pub roll: i32,
    pub modifier: i32,
    pub caused_by: Option<PlayerId>,
}

pub fn resolve_injury_roll(m: &mut Match, args: ResolveInjuryRollArgs) -> Flow<InjuryVerdict> {
    let ResolveInjuryRollArgs {
        player,
        roll,
        modifier,
        caused_by,
    } = args;
    let mut ctx = InjuryRollContext {
        player,
        caused_by,
        roll,
        modifier,
        table: InjuryTableKind::Standard,
        ko_downgrade: None,
        result: InjuryResult::Stunned,
        triggers: Vec::new(),
    };
    fold_injury_roll(
        m,
        &InjuryParties { player, caused_by }.participants(),
        &mut ctx,
    )?;
    let total = roll.saturating_add(modifier);
    let table = injury_table_for(m, m.find_team(m.player(player)?.team));
    let band = injury_band(table, ctx.table, total);
    let downgrade = ctx
        .ko_downgrade
        .filter(|_| band == InjuryBand::Ko && total == lowest_ko(table, ctx.table));
    let band = if downgrade.is_some() {
        InjuryBand::Stunned
    } else {
        band
    };
    let verdict = injury_verdict(m, band, player)?;
    ctx.triggers.extend(downgrade);
    m.announce(ctx.triggers)?;
    Ok(verdict)
}

const CASUALTIES: [InjuryResult; 3] = [
    InjuryResult::BadlyHurt,
    InjuryResult::SeriouslyHurt,
    InjuryResult::Dead,
];

fn is_casualty(result: InjuryResult) -> bool {
    CASUALTIES.contains(&result)
}

#[must_use]
pub fn reported_injury(m: &Match, player: PlayerId, result: InjuryResult) -> InjuryResult {
    if is_casualty(result) && is_frog(m, player) {
        InjuryResult::BadlyHurt
    } else {
        result
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Injury {
    pub player: PlayerId,
    pub modifier: i32,
    pub caused_by: Option<PlayerId>,
    pub cause: Option<CasualtyCause>,
    pub roll: Option<i32>,
    pub casualty_is_badly_hurt: bool,
    pub stunned_is_knocked_out: bool,
}

impl Injury {
    #[must_use]
    pub const fn of(player: PlayerId) -> Self {
        Self {
            player,
            modifier: 0,
            caused_by: None,
            cause: None,
            roll: None,
            casualty_is_badly_hurt: false,
            stunned_is_knocked_out: false,
        }
    }

    fn overridden(&self, result: InjuryResult) -> InjuryResult {
        if self.stunned_is_knocked_out && result == InjuryResult::Stunned {
            return InjuryResult::Ko;
        }
        if self.casualty_is_badly_hurt && is_casualty(result) {
            return InjuryResult::BadlyHurt;
        }
        result
    }

    fn blame(&self) -> Blame {
        Blame {
            caused_by: self.caused_by,
            cause: self.cause.unwrap_or(CasualtyCause::Special),
        }
    }
}

fn injury_total(m: &mut Match, op: &Injury) -> Flow<i32> {
    let hurt = m.player(op.player)?;
    let (reason, team) = (format!("Injury Roll ({})", hurt.name()), hurt.team);
    match op.roll {
        Some(roll) => Ok(roll),
        None => m.roll_2d6(&reason, Some(team)),
    }
}

pub fn injury(m: &mut Match, op: Injury) -> Flow {
    let text = format!("Injury Roll for {}", m.player(op.player)?.name());
    m.emit(Event::Notification(text))?;
    let roll = injury_total(m, &op)?;
    let verdict = resolve_injury_roll(
        m,
        ResolveInjuryRollArgs {
            player: op.player,
            roll,
            modifier: op.modifier,
            caused_by: op.caused_by,
        },
    )?;
    let verdict = InjuryVerdict {
        result: op.overridden(verdict.result),
        ..verdict
    };
    report(m, &op, &verdict)?;
    m.wait_for_dice();
    match verdict.result {
        InjuryResult::Stunned => stunned(m, op.player),
        InjuryResult::Ko => knocked_out(m, &op, verdict.knockout),
        InjuryResult::BadlyHurt | InjuryResult::SeriouslyHurt | InjuryResult::Dead => {
            suffer_casualty(m, op, casualty_record_for(verdict.result, verdict.casualty))
        }
    }
}

fn report(m: &mut Match, op: &Injury, verdict: &InjuryVerdict) -> Flow {
    let hurt = m.player(op.player)?;
    let rolled = InjuryRolled {
        player: op.player,
        result: reported_injury(m, op.player, verdict.result),
        roll_type: format!("Injury Roll ({})", hurt.name()),
        dice_team: Some(hurt.team),
        casualty_roll: verdict.casualty.map(|_| true),
        stunned_to_reserves: None,
        causer: op.caused_by,
    };
    m.emit(Event::InjuryRolled(rolled))
}

fn stunned(m: &mut Match, player: PlayerId) -> Flow {
    m.emit(Event::Notification("STUNNED!".into()))?;
    m.player_mut(player)?.status = Status::Stunned;
    m.emit_status(player)
}

fn knocked_out(m: &mut Match, op: &Injury, knockout: Knockout) -> Flow {
    let player = op.player;
    m.emit(Event::Notification("KNOCKED OUT!".into()))?;
    let position = m.player(player)?.at;
    if offer_apothecary(
        m,
        player,
        ApothecaryOffer::Ko {
            location: Location::Pitch,
            position,
        },
    )? {
        return Ok(());
    }
    let destination = knocked_out_box(m, player)?;
    move_player_to_box(m, player, destination)?;
    if knockout == Knockout::Serious && destination == PlayerDestination::Ko {
        record_serious_knockout(m, player, op.blame())?;
    }
    Ok(())
}

fn suffer_casualty(m: &mut Match, op: Injury, outcome: CasualtyRecord) -> Flow {
    m.emit(Event::Notification("CASUALTY!".into()))?;
    m.player_mut(op.player)?.status = Status::Injured;
    inflict_casualty(m, op.player, op.blame())?;
    let Injury {
        player,
        caused_by,
        cause,
        ..
    } = op;
    let outcome = CasualtyOutcome::Rolled(outcome);
    m.add_next(move |m| {
        casualty(
            m,
            Casualty {
                player,
                outcome,
                caused_by,
                cause,
            },
        )
    })
}
