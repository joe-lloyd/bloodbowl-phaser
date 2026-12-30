use alloc::rc::Rc;
use core::cell::OnceCell;

use domain::state::words::Action;

use crate::{
    activation_context::{Context, ContextArgs, context, for_activation},
    activations::turn_left_for,
    available::ListedActions,
    board::{Board, FieldPlayer},
    candidates::Candidate,
    weights::Weights,
};

pub struct Pricing<'a> {
    board: Rc<Board<'a>>,
    w: Rc<Weights>,
    made: OnceCell<Context<'a>>,
}

impl<'a> Pricing<'a> {
    #[must_use]
    pub fn of(board: &Rc<Board<'a>>, w: &Rc<Weights>) -> Self {
        Self {
            board: Rc::clone(board),
            w: Rc::clone(w),
            made: OnceCell::new(),
        }
    }

    #[must_use]
    pub fn weights(&self) -> &Weights {
        &self.w
    }

    #[must_use]
    pub fn price(&self) -> &Context<'a> {
        self.made.get_or_init(|| turn_pricing(&self.board, &self.w))
    }
}

#[derive(Clone, Copy)]
pub struct Asked<'b, 'a> {
    pub board: &'b Rc<Board<'a>>,
    pub candidates: &'b [Candidate],
    pub price: Option<&'b Pricing<'a>>,
}

fn waiting(board: &Board) -> ListedActions {
    let mut listed = ListedActions::default();
    let game = board.game;
    if game.turn.team != Some(board.us) {
        return listed;
    }
    let active = game.active.as_ref().map(|active| active.player);
    let is_waiting = |player: &&FieldPlayer| {
        Some(player.id) != active && !game.turn.activated.contains(&player.id)
    };
    for player in board.ours().iter().filter(is_waiting) {
        listed.add(player.id, Action::Move);
    }
    listed
}

#[must_use]
pub fn turn_pricing<'a>(board: &Rc<Board<'a>>, w: &Rc<Weights>) -> Context<'a> {
    let available = waiting(board).into();
    let c = context(ContextArgs {
        board: Rc::clone(board),
        w: Rc::clone(w),
        available,
        skill_plans: true,
    });
    let active = board.game.active.as_ref().map(|active| active.player);
    match board.ours().iter().find(|player| Some(player.id) == active) {
        Some(actor) => for_activation(&c, actor, turn_left_for(&c, actor.id)),
        None => c,
    }
}
