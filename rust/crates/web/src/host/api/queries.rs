use boundary::canonical;
use domain::{
    game::{Halt, Match},
    managers::{
        movement_manager::get_available_movements, movement_shared::movement_used,
        setup_manager::is_available,
    },
    service::{
        activation::{can_activate, has_player_acted},
        dispatch::has_used_blitz_block,
        inducements::inducement_offer,
        match_start::can_coin_flip,
    },
    state::player::Player,
    validators::jump_reach::MoveReach,
    wire::Wire as _,
};
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

use super::{Host, failed};

fn find<'a>(game: &'a Match, key: &str) -> Option<&'a Player> {
    game.everyone().find(|p| p.card.key.as_ref() == key)
}

#[wasm_bindgen]
impl Host {
    #[wasm_bindgen(js_name = canActivate)]
    #[must_use]
    pub fn can_activate(&self, key: &str) -> bool {
        let game = self.show.seen();
        find(&game, key).is_some_and(|p| can_activate(&game, p.id))
    }

    #[wasm_bindgen(js_name = hasPlayerActed)]
    #[must_use]
    pub fn has_player_acted(&self, key: &str) -> bool {
        let game = self.show.seen();
        find(&game, key).is_some_and(|p| has_player_acted(&game, p.id))
    }

    #[wasm_bindgen(js_name = hasUsedBlitzBlock)]
    #[must_use]
    pub fn has_used_blitz_block(&self, key: &str) -> bool {
        let game = self.show.seen();
        find(&game, key).is_some_and(|p| has_used_blitz_block(&game, p.id))
    }

    #[wasm_bindgen(js_name = canCoinFlip)]
    #[must_use]
    pub fn can_coin_flip(&self) -> bool {
        can_coin_flip(&self.show.seen())
    }

    #[wasm_bindgen(js_name = setupEligible)]
    #[must_use]
    pub fn setup_eligible(&self, key: &str) -> bool {
        let game = self.show.seen();
        find(&game, key).is_some_and(|p| is_available(&game, p))
    }

    #[wasm_bindgen(js_name = movementUsed)]
    #[must_use]
    pub fn movement_used(&self, key: &str) -> i32 {
        let game = self.show.seen();
        find(&game, key).map_or(0, |p| movement_used(&game, p.id))
    }

    #[wasm_bindgen(js_name = availableMovements)]
    #[must_use]
    pub fn available_movements(&self, key: &str, reach: &str) -> Vec<i32> {
        let game = self.show.seen();
        let Some(p) = find(&game, key) else {
            return Vec::new();
        };
        let how = match reach {
            "jump" => MoveReach::Jump,
            "step" => MoveReach::Step,
            _ => MoveReach::Walk,
        };
        get_available_movements(&game, p, how)
            .into_iter()
            .flat_map(|at| [at.square.column(), at.square.row(), at.cost])
            .collect()
    }

    #[wasm_bindgen(js_name = inducementOffer)]
    pub fn inducement_offer(&self) -> Result<String, JsValue> {
        let mut game = (*self.show.seen()).clone();
        let offer = inducement_offer(&mut game).map_err(|halt| match halt {
            Halt::Fault(reason) => failed(reason),
            Halt::Unanswered => failed("Inducements need a decision"),
        })?;
        Ok(canonical(&offer.to_json(&game.names())))
    }
}
