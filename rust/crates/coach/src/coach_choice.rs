use alloc::{string::String, vec::Vec};

use domain::commands::MoveStep;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct CoachChoice {
    pub index: usize,
    pub note: Option<String>,
    pub path: Option<Vec<MoveStep>>,
    pub open_path: Option<Vec<MoveStep>>,
}
