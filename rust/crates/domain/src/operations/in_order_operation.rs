use alloc::{boxed::Box, vec::Vec};

use crate::{
    game::{Flow, Halt, Match, Task},
    state::words::Phase,
};

#[must_use]
pub const fn drive_over(phase: Phase) -> bool {
    matches!(phase, Phase::Touchdown | Phase::Setup | Phase::Halftime | Phase::GameOver)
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

pub(crate) fn leave_queued(m: &mut Match, begin: impl FnOnce(&mut Match) -> Flow) -> Flow {
    if m.is_working() {
        return begin(m);
    }
    m.work.is_running = true;
    m.work.is_from_rest = true;
    let begun = begin(m);
    m.work.is_from_rest = false;
    m.work.is_running = false;
    begun
}

pub fn from_rest(m: &mut Match, begin: impl FnOnce(&mut Match) -> Flow) -> Flow {
    let begun = leave_queued(m, begin);
    if m.is_working() || begun == Err(Halt::Unanswered) {
        return begun;
    }
    m.add(|_| Ok(()))?;
    begun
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
