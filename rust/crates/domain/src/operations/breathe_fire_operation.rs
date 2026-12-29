use alloc::format;

use crate::{
    events::{CasualtyCause, Event},
    game::{Flow, Match},
    ids::PlayerId,
    operations::{
        armour_operation::{Armour, armour},
        knock_down::{bounce_if_ball_under, knock_down_player},
        special_action_target::{AdjacentTarget, Duel, Opening, adjacent_target},
    },
    rolls::Check,
    skill::Skill,
    state::{
        player::Player,
        words::{Stat, Status},
    },
};

const BURNS_ON: i32 = 4;
const STRONG_FROM: i32 = 5;

fn opening(_: &Player, target: &Player) -> Opening {
    Opening {
        notice: None,
        skill: Skill::BreatheFire,
        effect: format!("Breathe Fire: a gout of flame at {}", target.name()),
    }
}

fn knocked_down(m: &mut Match, player: PlayerId, hit: Armour) -> Flow {
    knock_down_player(m, player)?;
    bounce_if_ball_under(m, player)?;
    m.add_next(move |m| armour(m, hit))
}

fn resolve(m: &mut Match, duel: Duel) -> Flow {
    let Duel { attacker, target } = duel;
    let breather = m.player(attacker)?;
    let (name, team) = (breather.card.name.clone(), Some(breather.team));
    let is_strong = m.player(target)?.stats.get(Stat::St) >= STRONG_FROM;
    let modifier = if is_strong { -1 } else { 0 };
    let check = Check { reason: "Breathe Fire", target: BURNS_ON, modifier, player: Some(&name), team };
    let checked = m.roll_skill_check(check)?;
    match checked.roll {
        1 => {
            m.emit(Event::Notification("The flame washes back!".into()))?;
            knocked_down(m, attacker, Armour::of(attacker))?;
            m.trigger_turnover("Knocked Down by their own fire")
        }
        6 => {
            m.emit(Event::Notification("ENGULFED!".into()))?;
            let hit = Armour { cause: CasualtyCause::Special, ..Armour::by(target, attacker) };
            knocked_down(m, target, hit)
        }
        _ if checked.success => place_prone(m, target),
        _ => m.emit(Event::Notification("The flame gutters out.".into())),
    }
}

fn place_prone(m: &mut Match, target: PlayerId) -> Flow {
    let text = format!("{} is Placed Prone!", m.player(target)?.name());
    m.emit(Event::Notification(text))?;
    m.player_mut(target)?.status = Status::Prone;
    m.emit_status(target)?;
    bounce_if_ball_under(m, target).map(|_| ())
}

pub fn breathe_fire(m: &mut Match, op: Duel) -> Flow {
    let rules = AdjacentTarget {
        not_adjacent: "Target must be Marked by the breather!",
        opening,
        resolve,
        finish: Match::finish_activation,
    };
    adjacent_target(m, op, rules)
}
