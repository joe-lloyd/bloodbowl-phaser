use boundary::canonical;
use domain::{
    game::{Halt, Match},
    legal::menu::action_menu,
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
    skill::Skill,
    skills::reroll_arbiter::{
        TeamRerollKind, next_team_reroll, once_available, team_rerolls_left_for,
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
    #[wasm_bindgen(js_name = nextTeamReroll)]
    #[must_use]
    pub fn next_team_reroll(&self, key: &str) -> Option<String> {
        let game = self.show.seen();
        let team = game.teams.iter().find(|t| t.card.key.as_ref() == key)?;
        let kind = match next_team_reroll(&game, team.id)? {
            TeamRerollKind::Free => "free",
            TeamRerollKind::Team => "team",
            TeamRerollKind::Leader => "leader",
        };
        Some(String::from(kind))
    }

    #[wasm_bindgen(js_name = teamRerollsLeftFor)]
    #[must_use]
    pub fn team_rerolls_left_for(&self, key: &str) -> i32 {
        let game = self.show.seen();
        game.teams
            .iter()
            .find(|t| t.card.key.as_ref() == key)
            .map_or(0, |team| team_rerolls_left_for(&game, team.id))
    }

    #[wasm_bindgen(js_name = onceAvailable)]
    #[must_use]
    pub fn once_available(&self, key: &str, word: &str) -> bool {
        let game = self.show.seen();
        find(&game, key)
            .zip(Skill::from_word(word))
            .is_some_and(|(player, skill)| once_available(&game, player.id, skill))
    }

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

    #[wasm_bindgen(js_name = actionMenu)]
    #[must_use]
    pub fn action_menu(&self, key: &str) -> Option<String> {
        let game = self.show.seen();
        let menu = action_menu(&game, find(&game, key)?)?;
        Some(canonical(&menu.to_json(&game.names())))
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
