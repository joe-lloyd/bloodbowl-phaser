use alloc::{boxed::Box, vec::Vec};

use crate::{
    game::{Flow, Halt, Match, Task},
    state::words::Phase,
};

const DRIVE_OVER: [Phase; 4] = [
    Phase::Touchdown,
    Phase::Setup,
    Phase::Halftime,
    Phase::GameOver,
];

#[must_use]
pub fn drive_over(phase: Phase) -> bool {
    DRIVE_OVER.contains(&phase)
}

pub fn in_order(m: &mut Match, operations: Vec<Task>) -> Flow {
    m.let_caller_finish()?;
    for operation in operations {
        if drive_over(m.phase) {
            return Ok(());
        }
        m.run_to_rest(operation)?;
    }
    Ok(())
}

pub(crate) fn leave_queued(m: &mut Match, work: impl FnOnce(&mut Match) -> Flow) -> Flow {
    if m.is_working() {
        return work(m);
    }
    m.work.is_running = true;
    m.work.is_from_rest = true;
    let outcome = work(m);
    m.work.is_from_rest = false;
    m.work.is_running = false;
    outcome
}

pub fn from_rest(m: &mut Match, work: impl FnOnce(&mut Match) -> Flow) -> Flow {
    let outcome = leave_queued(m, work);
    if m.is_working() || outcome == Err(Halt::Unanswered) {
        return outcome;
    }
    m.add(|_| Ok(()))?;
    outcome
}

#[must_use]
pub(crate) fn starts_at_once(m: &Match) -> bool {
    m.work.is_from_rest && m.work.queue.is_empty()
}

pub(crate) fn add_next_from_rest(m: &mut Match, operation: Task) -> Flow {
    if m.work.is_from_rest && !m.work.queue.is_empty() {
        m.work.queue.insert(1, operation);
        return Ok(());
    }
    m.add_next(operation)
}

pub(crate) fn queue_in_order(m: &mut Match, operations: Vec<Task>) -> Flow {
    add_next_from_rest(m, Box::new(move |m| in_order(m, operations)))
}
