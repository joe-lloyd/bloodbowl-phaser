use domain::{
    commands::Command,
    events::InjuryResult,
    ids::PlayerId,
    inducements::{
        apothecary::apothecaries_left,
        bribes::{BRIBE_DECISION, bribes_left},
        inventory::inducement_uses_left,
        potion_tables::{Potion, PotionOutcome, potion_outcome},
    },
    skill::Skill,
    state::{
        inducements::Inducement,
        player::Player,
        questions::{ApothecaryQuestion, CasualtyType, Location, ReactionQuestion, ResultKind},
        words::Status,
    },
};

use crate::{
    activation_context::Context,
    candidates::Candidate,
    decision_picks::first,
    player_worth::{
        HALF_SAVED, Hold, Use, Valuer, drive_turns, hold_worth, lasting_worth, later_uses,
        match_turns_left, turns_worth,
    },
};

const ROLL_SAVES: f64 = 5.0 / 6.0;
const POTION_FACES: f64 = 8.0;

fn turns_left(v: Valuer) -> f64 {
    f64::from(match_turns_left(v.board))
}

fn patched_worth(v: Valuer, pending: &ApothecaryQuestion, patient: &Player) -> f64 {
    let turns = turns_left(v);
    let rest = turns_worth(v, patient, turns);
    match pending.result {
        ResultKind::Ko => {
            let drive = turns_worth(v, patient, turns.min(drive_turns(v.board)));
            let later = HALF_SAVED * (rest - drive);
            if pending.location == Some(Location::Pitch) {
                drive + later
            } else {
                later
            }
        }
        ResultKind::Casualty => {
            let is_mild = pending.casualty == Some(CasualtyType::BadlyHurt);
            HALF_SAVED
                * (rest
                    + if is_mild {
                        0.0
                    } else {
                        lasting_worth(v, patient)
                    })
        }
    }
}

fn hurt_later(v: Valuer<'_, '_>, saved: f64) -> impl Fn(&Player) -> Use {
    let turns = turns_left(v);
    move |mate| Use {
        worth: saved * HALF_SAVED * turns_worth(v, mate, turns / 2.0),
        rate: v.w.hurt_rate,
    }
}

#[must_use]
pub fn apothecary_choice(
    v: Valuer,
    pending: &ApothecaryQuestion,
    candidates: &[Candidate],
) -> Option<usize> {
    let game = v.board.game;
    let patient = game.find(pending.player)?;
    let now = patched_worth(v, pending, patient);
    let later = later_uses(v, patient, hurt_later(v, 1.0));
    let held = apothecaries_left(game, v.board.us);
    let does_treat = now
        >= hold_worth(Hold {
            now,
            later: &later,
            turns: turns_left(v),
            held,
        });
    first(
        candidates,
        |command| matches!(command, Command::UseApothecary(answer) if answer.accept == does_treat),
    )
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Draught {
    recover: f64,
    harm: f64,
    boost: f64,
}

fn outcome_odds(potion: Potion, outcome: PotionOutcome) -> Draught {
    match outcome {
        PotionOutcome::Dies(_) | PotionOutcome::Casualty(_) => Draught {
            harm: 1.0,
            ..Draught::default()
        },
        PotionOutcome::Nothing(_) => Draught::default(),
        PotionOutcome::Superior(_) => Draught {
            recover: 1.0,
            harm: 0.0,
            boost: 1.0,
        },
        PotionOutcome::Boost(_) => {
            let boost = if potion == Potion::Superior { 1.0 } else { 0.0 };
            Draught {
                recover: 1.0,
                harm: 0.0,
                boost,
            }
        }
    }
}

fn draught(potion: Potion) -> Draught {
    let faces = (1..=8).filter_map(|roll| potion_outcome(potion, roll).ok());
    faces
        .map(|outcome| outcome_odds(potion, outcome))
        .fold(Draught::default(), |odds, face| Draught {
            recover: odds.recover + face.recover / POTION_FACES,
            harm: odds.harm + face.harm / POTION_FACES,
            boost: odds.boost + face.boost / POTION_FACES,
        })
}

const fn out_of_play(status: Status) -> f64 {
    match status {
        Status::Injured => 1.0,
        Status::Ko => HALF_SAVED,
        Status::Active
        | Status::Prone
        | Status::Stunned
        | Status::Dead
        | Status::Reserve
        | Status::Removed => 0.0,
    }
}

fn drink_worth(v: Valuer, player: &Player, odds: Draught) -> f64 {
    let rest = turns_worth(v, player, turns_left(v));
    let out = out_of_play(player.status);
    odds.recover * out * rest + odds.boost * v.w.potion_boost * rest
        - odds.harm * ((1.0 - out) * rest + lasting_worth(v, player))
}

#[must_use]
pub fn potion_patient<'p>(
    v: Valuer,
    patients: &[&'p Player],
    potion: Potion,
) -> Option<&'p Player> {
    let odds = draught(potion);
    let rated = patients
        .iter()
        .map(|patient| (*patient, drink_worth(v, patient, odds)));
    let (patient, worth) = rated.reduce(|best, next| if next.1 > best.1 { next } else { best })?;
    let later = later_uses(v, patient, hurt_later(v, odds.recover));
    let held = inducement_uses_left(v.board.game, v.board.us, potion.inducement());
    let kept = hold_worth(Hold {
        now: worth,
        later: &later,
        turns: turns_left(v),
        held,
    });
    (worth > kept).then_some(patient)
}

fn is_told(pending: &ReactionQuestion, result: InjuryResult) -> bool {
    pending
        .prompt
        .split("is ")
        .skip(1)
        .any(|rest| rest.starts_with(result.word()))
}

fn calls_sawbones(v: Valuer, pending: &ReactionQuestion) -> Option<bool> {
    let game = v.board.game;
    let patient = game.find(pending.player)?;
    let turns = turns_left(v);
    let back = if is_told(pending, InjuryResult::BadlyHurt) {
        1.0
    } else {
        HALF_SAVED
    };
    let lasting = lasting_worth(v, patient);
    let now = if is_told(pending, InjuryResult::Dead) {
        ROLL_SAVES * (back * turns_worth(v, patient, turns) + lasting)
    } else {
        ROLL_SAVES * back * turns_worth(v, patient, turns) - (1.0 - ROLL_SAVES) * lasting
    };
    let later = later_uses(v, patient, |mate| Use {
        worth: ROLL_SAVES * HALF_SAVED * turns_worth(v, mate, turns / 2.0),
        rate: v.w.hurt_rate * HALF_SAVED,
    });
    let held = inducement_uses_left(game, v.board.us, Inducement::Sawbones);
    Some(
        now > hold_worth(Hold {
            now,
            later: &later,
            turns,
            held,
        }),
    )
}

fn is_secret_weapon(player: &Player) -> bool {
    player.has(Skill::SecretWeapon)
}

fn bribes(c: &Context, player: PlayerId) -> Option<bool> {
    let v = c.valuer();
    let game = c.board.game;
    let player = game.find(player)?;
    let turns = turns_left(v);
    let drive = drive_turns(&c.board);
    let kept = |player: &Player, rest: f64| {
        turns_worth(
            v,
            player,
            if is_secret_weapon(player) {
                turns.min(drive)
            } else {
                rest
            },
        )
    };
    let is_our_turn = game.turn.team == Some(c.board.us);
    let now = ROLL_SAVES * (kept(player, turns) + if is_our_turn { c.turnover } else { 0.0 });
    let later = later_uses(v, player, |mate| Use {
        worth: ROLL_SAVES * kept(mate, turns / 2.0),
        rate: if is_secret_weapon(mate) {
            1.0 / drive
        } else {
            c.w.send_off_rate
        },
    });
    let held = bribes_left(game, c.board.us);
    Some(
        now >= hold_worth(Hold {
            now,
            later: &later,
            turns,
            held,
        }),
    )
}

#[must_use]
pub fn healing_reaction(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    if pending.skill == BRIBE_DECISION {
        bribes(c, pending.player)
    } else {
        calls_sawbones(c.valuer(), pending)
    }
}
