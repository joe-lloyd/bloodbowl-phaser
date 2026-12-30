use alloc::rc::Rc;
use domain::{
    commands::{ChooseBiteTarget, ChooseInducement, Command},
    events::Event,
    game::Match,
    square::Square,
    state::questions::{BiteQuestion, ChoiceKind, InducementQuestion, Pending, Question, Spell},
};

use super::{controller::Interaction, state::Click};
use crate::show::on;

const BITE: u32 = 0x00ef_4444;
const SPELL: u32 = 0x00f9_7316;

fn wizard(game: &Match) -> Option<&InducementQuestion> {
    let Some(Pending::Inducement(asked)) = &game.pending else {
        return None;
    };
    (asked.kind == ChoiceKind::SportsWizard).then_some(asked)
}

impl Interaction {
    pub(super) fn listen_to_targets(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::DecisionRequested(Question::Bite(asked)) => this.mark_bite(asked));
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::WizardTargeting(aim) => this.aim_spell(aim.spell));
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::DecisionResolved(answer) => {
            match answer.kind.as_str() {
                "bite-target" => this.clear_bite(),
                "inducement-choice" => this.aim_spell(None),
                _ => {}
            }
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::GameStateRestored(_) => this.restore_targets());
        self.restore_targets();
    }

    fn restore_targets(&self) {
        self.aim_spell(None);
        if let Some(Pending::Bite(asked)) = &self.show.live().pending {
            self.mark_bite(asked);
        } else {
            self.clear_bite();
        }
    }

    fn clear_bite(&self) {
        for player in self.bite_targets.take() {
            self.scene.unhighlight_player(player);
        }
        self.pitch.remove_targets();
    }

    fn mark_bite(&self, asked: &BiteQuestion) {
        self.clear_bite();
        if !self.show.viewer().coaches(asked.chooser) {
            return;
        }
        let game = self.show.live();
        self.bite_targets.replace(asked.targets.clone());
        for &id in &asked.targets {
            if let Some(at) = game.find(id).and_then(|player| player.at) {
                self.scene.highlight_player(id, BITE);
                self.pitch.mark_target(at, BITE);
            }
        }
    }

    fn aim_spell(&self, spell: Option<Spell>) {
        self.spell.set(None);
        self.pitch.remove_targets();
        let game = self.show.live();
        let Some(asked) = wizard(&game) else {
            return;
        };
        if !self.show.viewer().coaches(asked.chooser) {
            return;
        }
        self.spell.set(spell);
        if spell == Some(Spell::Zap) {
            for &id in &asked.players {
                if let Some(at) = game.find(id).and_then(|player| player.at) {
                    self.pitch.mark_target(at, SPELL);
                }
            }
        }
    }

    pub(super) fn preview_fireball(&self, square: Square) {
        if self.spell.get() != Some(Spell::Fireball) {
            return;
        }
        self.pitch.remove_targets();
        for dx in -1..=1 {
            for dy in -1..=1 {
                let at = square.plus(Square::new(dx, dy));
                if self.is_on_grid(at, 0) {
                    self.pitch.mark_target(at, SPELL);
                }
            }
        }
    }

    pub(super) fn pick_target(&self, game: &Match, click: Click) -> bool {
        if let Some(Pending::Bite(asked)) = &game.pending {
            if let Some(id) = click.player.filter(|id| asked.targets.contains(id)) {
                self.clear_bite();
                self.show
                    .command(&Command::ChooseBiteTarget(ChooseBiteTarget {
                        player: Some(id),
                    }));
            }
            return true;
        }
        let (Some(spell), Some(asked)) = (self.spell.get(), wizard(game)) else {
            return false;
        };
        let (player, x, y) = match spell {
            Spell::Zap => {
                let Some(id) = click.player.filter(|id| asked.players.contains(id)) else {
                    return true;
                };
                (Some(id), None, None)
            }
            Spell::Fireball => (None, Some(click.square.column()), Some(click.square.row())),
        };
        self.show
            .command(&Command::ChooseInducement(ChooseInducement {
                player,
                x,
                y,
                spell: Some(spell),
                skill: None,
                stat: None,
            }));
        true
    }
}
