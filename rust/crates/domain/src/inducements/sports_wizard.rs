use alloc::{format, vec::Vec};

use crate::{
    events::{BombExploded, CasualtyCause, Event},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        match_inducements::{
            ask_choice, choice_question, holds_sports_wizard, spend_sports_wizard, turn_into_frog,
        },
        novice_wizard::{ball_under, bounce_next, drop_prone},
    },
    operations::armour_operation::{Armour, armour},
    rules::balls::ground_ball,
    square::Square,
    state::{
        questions::{ChoiceKind, InducementQuestion, Spell},
        words::Status,
    },
};

const SPELLS: [Spell; 2] = [Spell::Fireball, Spell::Zap];
const FIREBALL_HITS_ON: i32 = 4;
const FIREBALL_ARMOUR_MODIFIER: i32 = 1;

pub fn cast_sports_wizard(m: &mut Match, team: TeamId) -> Flow {
    if !holds_sports_wizard(m, team) {
        return Ok(());
    }
    let on_pitch: Vec<PlayerId> = m
        .everyone()
        .filter(|player| player.at.is_some())
        .map(|player| player.id)
        .collect();
    let question = InducementQuestion {
        spells: Some(SPELLS.to_vec()),
        optional: true,
        ..choice_question(ChoiceKind::SportsWizard, team, on_pitch.clone())
    };
    let answer = ask_choice(m, question)?;
    let target = answer.player.filter(|player| on_pitch.contains(player));
    match (answer.spell, answer.square, target) {
        (Some(Spell::Fireball), Some(square), _) => {
            spend_sports_wizard(m, team)?;
            fireball(m, team, square)
        }
        (Some(Spell::Zap), _, Some(target)) => {
            spend_sports_wizard(m, team)?;
            zap(m, team, target)
        }
        (Some(Spell::Fireball | Spell::Zap) | None, _, _) => Ok(()),
    }
}

fn blast_hits(m: &mut Match, team: TeamId, square: Square) -> Flow<Vec<PlayerId>> {
    let is_near = |at: Square| at.distance(square) <= 1;
    let blast: Vec<PlayerId> = m
        .everyone()
        .filter(|player| player.at.is_some_and(is_near))
        .map(|player| player.id)
        .collect();
    let mut hits = Vec::new();
    for player in blast {
        let reason = format!("Fireball ({})", m.player(player)?.name());
        if m.roll_d6(&reason, Some(team))? >= FIREBALL_HITS_ON {
            hits.push(player);
        }
    }
    Ok(hits)
}

fn fireball(m: &mut Match, team: TeamId, square: Square) -> Flow {
    let (x, y) = (square.column(), square.row());
    let text = format!(
        "Sports-Wizard ({}): Fireball at ({x},{y})",
        m.team(team)?.name()
    );
    m.emit(Event::GameLog(text))?;
    m.emit(Event::BombExploded(BombExploded { x, y }))?;
    let hits = blast_hits(m, team, square)?;
    let ball = ground_ball(m);
    let mut is_dropped = false;
    for &player in &hits {
        if m.player(player)?.is(Status::Active) {
            drop_prone(m, player)?;
            is_dropped = is_dropped || (ball.is_some() && m.player(player)?.at == ball);
        }
    }
    bounce_next(m, ball.filter(|_| is_dropped))?;
    for player in hits.into_iter().rev() {
        let hit = Armour {
            cause: CasualtyCause::Special,
            armour_modifier: FIREBALL_ARMOUR_MODIFIER,
            ..Armour::of(player)
        };
        m.add_next(move |m| armour(m, hit))?;
    }
    Ok(())
}

fn zap(m: &mut Match, team: TeamId, target: PlayerId) -> Flow {
    let victim = m.player(target)?;
    let (reason, strength) = (
        format!("Zap! ({})", victim.name()),
        i32::from(victim.stats.st),
    );
    let roll = m.roll_d6(&reason, Some(team))?;
    let is_turned = roll != 1 && (roll == 6 || roll >= strength);
    let (wizard, name) = (m.team(team)?.name(), m.player(target)?.name());
    if !is_turned {
        let text = format!("Sports-Wizard ({wizard}): Zap! misses {name}");
        return m.emit(Event::GameLog(text));
    }
    let text = format!("Sports-Wizard ({wizard}): {name} is turned into a Frog");
    turn_into_frog(m, target, 1)?;
    m.emit(Event::GameLog(text))?;
    m.emit_status(target)?;
    let ball = ball_under(m, target);
    bounce_next(m, ball)
}
