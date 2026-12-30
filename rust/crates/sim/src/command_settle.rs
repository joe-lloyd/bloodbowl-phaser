use domain::{commands::Command, engine::Reply, ids::TeamId};

pub(crate) struct Selection<T> {
    pub(crate) commands_left: usize,
    pub(crate) refused: Vec<T>,
    pub(crate) chosen: Option<T>,
    pub(crate) kicking_team: Option<TeamId>,
}

impl<T> Default for Selection<T> {
    fn default() -> Self {
        Self {
            commands_left: 0,
            refused: Vec::new(),
            chosen: None,
            kicking_team: None,
        }
    }
}

impl<T> Selection<T> {
    pub(crate) fn settle(&mut self, command: &Command, reply: &Reply, kicker: Option<TeamId>) {
        if self.commands_left == 0 {
            return;
        }
        self.commands_left -= 1;
        if reply.refusal.is_some() {
            self.commands_left = 0;
            self.refused.extend(self.chosen.take());
            return;
        }
        if matches!(command, Command::KickBall(_)) {
            self.kicking_team = kicker;
        }
        self.refused.clear();
    }
}
