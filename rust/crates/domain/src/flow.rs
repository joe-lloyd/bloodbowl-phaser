use alloc::boxed::Box;

use crate::{
    events::{DecisionResolved, Event},
    game::{Flow, Halt, Match},
    state::questions::{Answer, Pending, Question},
};

impl Match {
    pub fn add(&mut self, task: impl FnOnce(&mut Self) -> Flow + 'static) -> Flow {
        self.work.queue.push_back(Box::new(task));
        self.process()
    }

    pub fn add_next(&mut self, task: impl FnOnce(&mut Self) -> Flow + 'static) -> Flow {
        self.work.queue.push_front(Box::new(task));
        self.process()
    }

    pub fn add_before(
        &mut self,
        task: impl FnOnce(&mut Self) -> Flow + 'static,
        rest_of_caller: impl FnOnce(&mut Self) -> Flow + 'static,
    ) -> Flow {
        if self.work.is_running {
            self.work.queue.push_back(Box::new(task));
            return rest_of_caller(self);
        }
        self.finish_caller_later(rest_of_caller);
        self.add(task)
    }

    pub(crate) fn finish_caller_later(
        &mut self,
        rest_of_caller: impl FnOnce(&mut Self) -> Flow + 'static,
    ) {
        self.work.rest_of_caller = Some(Box::new(rest_of_caller));
    }

    pub fn let_caller_finish(&mut self) -> Flow {
        match self.work.rest_of_caller.take() {
            Some(rest_of_caller) => rest_of_caller(self),
            None => Ok(()),
        }
    }

    pub fn when_idle(&mut self, task: impl FnOnce(&mut Self) -> Flow + 'static) {
        self.work.when_idle.push_back(Box::new(task));
    }

    pub fn clear_queue(&mut self) {
        self.work.queue.clear();
    }

    #[must_use]
    pub const fn is_working(&self) -> bool {
        self.work.is_running
    }

    pub fn run_to_rest(&mut self, task: impl FnOnce(&mut Self) -> Flow + 'static) -> Flow {
        let mut later = core::mem::take(&mut self.work.queue);
        let was_running = core::mem::replace(&mut self.work.is_running, true);
        self.work.queue.push_back(Box::new(task));
        self.drain()?;
        self.work.queue.append(&mut later);
        self.work.is_running = was_running;
        Ok(())
    }

    fn process(&mut self) -> Flow {
        if self.work.is_running {
            return Ok(());
        }
        self.work.is_running = true;
        self.drain()?;
        self.work.is_running = false;
        Ok(())
    }

    fn drain(&mut self) -> Flow {
        while let Some(task) = self.work.queue.pop_front() {
            let outcome = task(self);
            match outcome.and(self.let_caller_finish()) {
                Err(Halt::Unanswered) => return Err(Halt::Unanswered),
                Err(Halt::Fault(message)) => {
                    self.faults.push(message);
                    self.work.queue.clear();
                }
                Ok(()) => {}
            }
        }
        Ok(())
    }

    pub fn settle(&mut self) -> Flow {
        self.process()?;
        while let Some(task) = self.work.when_idle.pop_front() {
            if let Err(Halt::Unanswered) = task(self) {
                return Err(Halt::Unanswered);
            }
            self.process()?;
        }
        Ok(())
    }

    fn answered(&mut self) -> Option<Answer> {
        let Some((answer, fresh_seed)) = self.answers.take() else {
            let answer = self.answers.live()?.reply(self)?;
            self.answers.count_live();
            return Some(answer);
        };
        if let Some(seed) = fresh_seed {
            self.dice.reseed(seed);
        }
        Some(answer)
    }

    pub fn ask(&mut self, question: Question) -> Flow<Answer> {
        if matches!(self.pending, Some(Pending::FollowUp(_))) {
            self.held_follow_up = self.pending.take();
        }
        let word = question.word();
        self.pending = Some(Pending::from(question.clone()));
        self.emit(Event::DecisionRequested(question))?;
        self.let_caller_finish()?;
        let answer = self.answered().ok_or(Halt::Unanswered)?;
        self.pending = None;
        self.resumed_at = self.log.len();
        self.reel.forget_sent();
        self.emit(Event::DecisionResolved(DecisionResolved {
            kind: word.into(),
            result: None,
        }))?;
        Ok(answer)
    }
}
