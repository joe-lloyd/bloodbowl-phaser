use alloc::{format, vec::Vec};

use crate::{
    events::{Event, PassAction},
    game::{Flow, Match},
    ids::PlayerId,
    operations::{
        bounce_operation::{Catch, CatchOptions, CatchPass, catch},
        pass_operation::{FinishPassActivation, finish_pass_activation},
    },
    rules::{balls::resting_ball, handoff::is_legal_handoff_target},
    skill::Skill,
    skills::{
        contexts::{CatchOrigin, HandoffDeclaredContext},
        folds::fold_handoff_declared,
    },
    square::Square,
    state::turn::BallId,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Handoff {
    pub passer: PlayerId,
    pub target: PlayerId,
}

fn squares_of(m: &Match, op: Handoff) -> Flow<Option<(Square, Square)>> {
    Ok(m.player(op.passer)?.at.zip(m.player(op.target)?.at))
}

fn is_refused(m: &mut Match, op: Handoff) -> Flow<bool> {
    let Handoff { passer, target } = op;
    let mut ctx = HandoffDeclaredContext {
        player: passer,
        target_player: target,
        refused: false,
        triggers: Vec::new(),
    };
    fold_handoff_declared(m, &[passer], &mut ctx)?;
    m.announce(ctx.triggers)?;
    Ok(ctx.refused)
}

pub fn handoff(m: &mut Match, op: Handoff) -> Flow {
    let Handoff { passer, target } = op;
    if squares_of(m, op)?.is_none() {
        return Ok(());
    }
    let mate = m.player(target)?;
    if !is_legal_handoff_target(m.player(passer)?, mate) {
        let notice = format!("{} is not a legal Hand-off target.", mate.name());
        return m.emit(Event::Notification(notice));
    }
    m.let_caller_finish()?;
    if is_refused(m, op)? {
        let notice = format!(
            "{} refuses to hand off to that team-mate!",
            m.player(passer)?.name()
        );
        m.emit(Event::Notification(notice))?;
        return m.finish_activation(passer);
    }
    let Some((from, to)) = squares_of(m, op)? else {
        return Ok(());
    };
    let ball = resting_ball(m, from);
    m.place_ball(ball, to)?;
    queue_handoff(m, op, ball)
}

fn queue_handoff(m: &mut Match, op: Handoff, ball: BallId) -> Flow {
    let Handoff { passer, target } = op;
    let hander = m.player(passer)?;
    let options = CatchOptions {
        origin: Some(CatchOrigin::Handoff),
        ball: Some(ball),
        ..CatchOptions::default()
    };
    let pass = Some(CatchPass {
        passer,
        passer_team: hander.team,
        accurate: true,
        action: PassAction::Handoff,
        set_piece: false,
    });
    let finish = FinishPassActivation {
        passer,
        give_and_go_exempt: hander.has(Skill::GiveAndGo),
        ball,
    };
    m.add_next(move |m| {
        catch(
            m,
            Catch {
                player: target,
                options,
                pass,
            },
        )
    })?;
    m.add(move |m| finish_pass_activation(m, finish))
}
