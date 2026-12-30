use alloc::format;

use crate::{
    events::{DecisionResolved, Event, InjuryResult},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        inventory::{inducement_uses_left, spend_inducement},
        match_inducements::is_frog,
    },
    operations::injury_verdict::{record_casualty, roll_casualty, suffer_lasting_injury},
    rules::{
        injury_tables::{casualty_grade_injuries, casualty_type, lasting_injury_of, milder_grade},
        plague_ridden::{ConfirmKillArgs, confirm_kill},
        player_location::{PlayerDestination, move_player_to_box},
    },
    square::Square,
    state::{
        inducements::Inducement,
        questions::{
            Answer, ApothecaryQuestion, ApothecaryWord, CasualtyGrade, CasualtyRoll, CasualtyType,
            Location, Question, ResultKind,
        },
        words::{Injury, Status},
    },
    variants::InjuryTable,
};

const APOTHECARY_INDUCEMENTS: [Inducement; 2] =
    [Inducement::WanderingApothecary, Inducement::PlagueDoctor];
const PATCHED_UP_ON: i32 = 4;

const fn recorded_injury(casualty: CasualtyType) -> Injury {
    match casualty {
        CasualtyType::BadlyHurt => Injury::BadlyHurt,
        CasualtyType::SeriouslyHurt => Injury::MissNextGame,
        CasualtyType::Dead => Injury::Dead,
    }
}

fn own_apothecary_available(m: &Match, team: TeamId) -> bool {
    let used = m
        .inducements
        .as_ref()
        .and_then(|inducements| inducements.apothecary_used.get(team));
    used != Some(&true) && m.find_team(team).is_some_and(|team| team.card.apothecary)
}

#[must_use]
pub fn apothecaries_left(m: &Match, team: TeamId) -> i32 {
    let bought: i32 = APOTHECARY_INDUCEMENTS
        .iter()
        .map(|&inducement| inducement_uses_left(m, team, inducement))
        .sum();
    i32::from(own_apothecary_available(m, team)).saturating_add(bought)
}

fn spend_apothecary(m: &mut Match, team: TeamId) -> Flow {
    if own_apothecary_available(m, team) {
        m.inducements
            .get_or_insert_default()
            .apothecary_used
            .set(team, true);
        return Ok(());
    }
    for inducement in APOTHECARY_INDUCEMENTS {
        if spend_inducement(m, team, inducement)? {
            break;
        }
    }
    Ok(())
}

#[derive(Clone, Copy, Debug)]
pub enum ApothecaryOffer {
    Ko {
        location: Location,
        position: Option<Square>,
    },
    Casualty {
        result: InjuryResult,
        roll: Option<CasualtyRoll>,
        kill: Option<ConfirmKillArgs>,
    },
}

fn question(player: PlayerId, team: TeamId, offer: ApothecaryOffer) -> ApothecaryQuestion {
    let asked = ApothecaryQuestion {
        kind: ApothecaryWord::Apothecary,
        id: alloc::string::String::new(),
        chooser: team,
        player,
        result: ResultKind::Ko,
        location: None,
        position: None,
        casualty: None,
        casualty_roll: None,
        killer: None,
        arms_plague_ridden: None,
    };
    match offer {
        ApothecaryOffer::Ko { location, position } => ApothecaryQuestion {
            location: Some(location),
            position,
            ..asked
        },
        ApothecaryOffer::Casualty { result, roll, kill } => ApothecaryQuestion {
            result: ResultKind::Casualty,
            casualty: Some(casualty_type(result)),
            casualty_roll: roll,
            killer: kill.and_then(|kill| kill.killer),
            arms_plague_ridden: kill.filter(|kill| kill.arms_plague_ridden).map(|_| true),
            ..asked
        },
    }
}

pub fn offer_apothecary(m: &mut Match, player: PlayerId, offer: ApothecaryOffer) -> Flow<bool> {
    let team = m.player(player)?.team;
    if apothecaries_left(m, team) == 0 || is_frog(m, player) {
        return Ok(false);
    }
    let inducements = m.inducements.get_or_insert_default();
    inducements.decision_seq = inducements.decision_seq.saturating_add(1);
    let id = format!("apothecary-{}", inducements.decision_seq);
    let request = ApothecaryQuestion {
        id,
        ..question(player, team, offer)
    };
    inducements.pending_apothecary = Some(request.clone());
    let answer = m.ask(Question::Apothecary(request.clone()))?;
    apply_apothecary_answer(m, &request, &answer)?;
    Ok(true)
}

pub fn resume_apothecary_decision(m: &mut Match, answer: &Answer) -> Flow {
    let pending = m
        .inducements
        .as_ref()
        .and_then(|inducements| inducements.pending_apothecary.clone());
    let Some(request) = pending else {
        return Ok(());
    };
    m.emit(Event::DecisionResolved(DecisionResolved {
        kind: "apothecary".into(),
        result: None,
    }))?;
    apply_apothecary_answer(m, &request, answer)
}

fn apply_apothecary_answer(m: &mut Match, request: &ApothecaryQuestion, answer: &Answer) -> Flow {
    let inducements = m.inducements.get_or_insert_default();
    if inducements
        .pending_apothecary
        .as_ref()
        .is_some_and(|pending| pending.id == request.id)
    {
        inducements.pending_apothecary = None;
    }
    if *answer != Answer::Accept(true) {
        apply_original_result(m, request)?;
        let text = format!(
            "{}'s Apothecary is held in reserve.",
            m.player(request.player)?.name()
        );
        return m.emit(Event::Notification(text));
    }
    spend_apothecary(m, request.chooser)?;
    match (request.casualty_roll, request.result) {
        (Some(first), _) => rulebook_patch_up(m, request, first),
        (None, ResultKind::Ko) => wake_up(m, request),
        (None, ResultKind::Casualty) => patch_up(m, request),
    }
}

fn apply_original_result(m: &mut Match, request: &ApothecaryQuestion) -> Flow {
    match request.result {
        ResultKind::Ko => move_player_to_box(m, request.player, PlayerDestination::Ko),
        ResultKind::Casualty => apply_casualty(m, request, request.casualty_roll),
    }
}

fn apply_casualty(m: &mut Match, request: &ApothecaryQuestion, roll: Option<CasualtyRoll>) -> Flow {
    let player = request.player;
    let is_dead = roll.map_or(request.casualty == Some(CasualtyType::Dead), |roll| {
        roll.grade == CasualtyGrade::Dead
    });
    if let Some(stat) = roll.and_then(|roll| roll.lasting) {
        suffer_lasting_injury(m, player, lasting_injury_of(stat))?;
    }
    if !is_dead {
        return move_player_to_box(m, player, PlayerDestination::Casualty);
    }
    move_player_to_box(m, player, PlayerDestination::Dead)?;
    let arms_plague_ridden = request.arms_plague_ridden == Some(true);
    confirm_kill(
        m,
        ConfirmKillArgs {
            victim: player,
            killer: request.killer,
            arms_plague_ridden,
        },
    )
}

fn wake_up(m: &mut Match, request: &ApothecaryQuestion) -> Flow {
    let position = request
        .position
        .filter(|_| request.location == Some(Location::Pitch));
    let destination = position.map_or(PlayerDestination::Reserves, |position| {
        PlayerDestination::Pitch {
            position,
            status: Status::Stunned,
        }
    });
    move_player_to_box(m, request.player, destination)?;
    let name = m.player(request.player)?.name();
    let text = if position.is_some() {
        format!("{name} is patched up — Stunned but stays on the pitch!")
    } else {
        format!("{name} is patched up and moves to the Reserves.")
    };
    m.emit(Event::Notification(text))
}

fn forget_injury(m: &mut Match, player: PlayerId, injury: Injury) -> Flow {
    let injuries = &mut m.player_mut(player)?.injuries;
    if let Some(place) = injuries.iter().rposition(|held| *held == injury) {
        injuries.remove(place);
    }
    Ok(())
}

fn patch_up(m: &mut Match, request: &ApothecaryQuestion) -> Flow {
    let player = request.player;
    let name = m.player(player)?.card.name.clone();
    let roll = m.roll_d6(
        &format!("Apothecary Patch-Up ({name})"),
        Some(request.chooser),
    )?;
    if roll < PATCHED_UP_ON {
        apply_original_result(m, request)?;
        return m.emit(Event::Notification(format!(
            "{name}'s Apothecary patch-up fails ({roll})."
        )));
    }
    if let Some(casualty) = request.casualty {
        forget_injury(m, player, recorded_injury(casualty))?;
    }
    move_player_to_box(m, player, PlayerDestination::Reserves)?;
    m.emit(Event::Notification(format!(
        "{name}'s Apothecary patch-up succeeds ({roll}) — to the Reserves!"
    )))
}

fn rulebook_patch_up(m: &mut Match, request: &ApothecaryQuestion, first: CasualtyRoll) -> Flow {
    let player = request.player;
    for &injury in casualty_grade_injuries(first.grade) {
        forget_injury(m, player, injury)?;
    }
    let rolled = roll_casualty(m, player, InjuryTable::Standard)?;
    let second = CasualtyRoll {
        grade: rolled.grade,
        lasting: rolled.lasting.map(|lasting| lasting.stat),
    };
    let is_first_milder = milder_grade(first.grade, second.grade) == first.grade;
    let kept = if is_first_milder { first } else { second };
    let name = m.player(player)?.name();
    let text = format!(
        "{name}'s Apothecary: the second Casualty roll is {}, so {name} is {}.",
        second.grade, kept.grade
    );
    m.emit(Event::Notification(text))?;
    if kept.grade == CasualtyGrade::BadlyHurt {
        return move_player_to_box(m, player, PlayerDestination::Reserves);
    }
    record_casualty(m, player, kept.grade)?;
    apply_casualty(m, request, Some(kept))
}
