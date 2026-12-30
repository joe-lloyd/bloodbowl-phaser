use alloc::{rc::Rc, vec::Vec};

use crate::{
    activations::{Activation, ActivationsArgs, activations},
    board::Board,
    candidates::Candidate,
    plan_steps::available_actions,
    weights::Weights,
};

pub(crate) fn declaration_plans(
    board: Rc<Board<'_>>,
    w: Rc<Weights>,
    candidates: &[Candidate],
) -> Vec<Activation> {
    activations(&ActivationsArgs {
        board,
        w,
        available: available_actions(candidates).into(),
        skill_plans: true,
    })
}
