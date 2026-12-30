use alloc::{string::String, vec::Vec};

use domain::commands::{Command, Move, MoveStep};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct CoachChoice {
    pub index: usize,
    pub note: Option<String>,
    pub path: Option<Vec<MoveStep>>,
    pub open_path: Option<Vec<MoveStep>>,
}

impl CoachChoice {
    #[must_use]
    pub fn routed(&self, command: &Command) -> Command {
        if let (Command::Move(walk), Some(path)) = (command, &self.path) {
            return Command::Move(Move {
                path: path.clone(),
                ..walk.clone()
            });
        }
        command.clone()
    }
}
