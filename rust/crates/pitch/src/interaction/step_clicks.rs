use alloc::format;

use domain::{
    commands::{
        BallAndChain, Command, Foul, Handoff, MultipleBlock, Pass, Punt, SpecialAction,
        SpecialActionUse, Stab, SwoopFacing, ThrowBomb, ThrowTeammate,
    },
    events::{Event, FinishPick, RollBlockDice, StepId},
    ids::PlayerId,
    managers::block_manager::preview_block,
    rules::{
        handoff::handoff_target_refusal_reason,
        throw_teammate::{is_throw_teammate_in_range, is_throwable_mate},
    },
    square::Square,
    state::{
        player::Player,
        words::{Action, BlockReplacement, TeamMateMode},
    },
};

use super::{
    action_steps::is_special,
    controller::Interaction,
    engine_work::spoken,
    ownership::is_standing_opponent,
    plan::hail_mary_throw,
    state::{Click, FinishKind, PlanFinish},
};
use crate::show::Outcome;

const TOO_FAR: &str =
    "Out of range — a team-mate can only be thrown to Quick or Short range!";

const fn swoop_of(pick: FinishPick) -> Option<SwoopFacing> {
    match pick {
        FinishPick::North => Some(SwoopFacing::North),
        FinishPick::East => Some(SwoopFacing::East),
        FinishPick::South => Some(SwoopFacing::South),
        FinishPick::West => Some(SwoopFacing::West),
        FinishPick::Plain | FinishPick::HailMary => None,
    }
}

pub(super) const fn attack(
    kind: Option<BlockReplacement>,
    attacker: PlayerId,
    defender: PlayerId,
) -> Command {
    let action = match kind {
        Some(BlockReplacement::Stab) => return Command::Stab(Stab { attacker, defender }),
        Some(BlockReplacement::Chainsaw) => SpecialAction::Chainsaw,
        Some(BlockReplacement::BreatheFire) => SpecialAction::BreatheFire,
        Some(BlockReplacement::Chomp) => SpecialAction::Chomp,
        Some(BlockReplacement::Vomit) => SpecialAction::Vomit,
        None => SpecialAction::Gaze,
    };
    Command::SpecialAction(SpecialActionUse {
        action,
        attacker,
        defender,
    })
}

fn within_one(from: Option<Square>, to: Square) -> bool {
    from.is_some_and(|from| from.distance(to) <= 1)
}

impl Interaction {
    pub(super) fn act(&self, command: &Command) {
        self.deselect_player();
        self.show.command(command);
    }

    async fn foul_at(&self, player: PlayerId, at: Square) {
        let command = Command::Foul(Foul {
            player,
            x: at.column(),
            y: at.row(),
        });
        self.is_busy.set(true);
        let (Ok(()) | Err(_)) = self.run(&command).await;
        self.is_busy.set(false);
        self.deselect_player();
    }

    fn pass_to(&self, click: Click, pick: FinishPick) {
        let game = self.show.live();
        let passer = self.selected.get().and_then(|passer| game.find(passer));
        let Some(passer) = passer.filter(|passer| click.player != Some(passer.id)) else {
            return;
        };
        let is_hail_mary = hail_mary_throw(passer, click.square, pick);
        let command = Command::Pass(Pass {
            player: passer.id,
            x: click.square.column(),
            y: click.square.row(),
            hail_mary: is_hail_mary.then_some(true),
        });
        match self.show.command(&command) {
            Outcome::Done | Outcome::Later => self.deselect_player(),
            Outcome::Refused(reason) => self.notify(spoken(&reason)),
        }
    }

    fn hand_off_to(&self, click: Click) {
        let game = self.show.live();
        let find = |player: Option<PlayerId>| player.and_then(|player| game.find(player));
        let pair = find(self.selected.get()).zip(find(click.player));
        let Some((hander, mate)) = pair.filter(|(hander, mate)| hander.id != mate.id) else {
            return;
        };
        if let Some(reason) = handoff_target_refusal_reason(hander, mate) {
            return self.notify(format!("Cannot hand off to {}: {reason}.", mate.name()));
        }
        self.act(&Command::Handoff(Handoff {
            player: hander.id,
            target: mate.id,
        }));
    }

    fn throw_team_mate_at(&self, at: Square, pick: FinishPick) {
        let Some((thrower, teammate)) = self.selected.get().zip(self.team_mate.get()) else {
            return;
        };
        let game = self.show.live();
        let from = game.find(thrower).and_then(|thrower| thrower.at);
        if from.is_some_and(|from| !is_throw_teammate_in_range(&game.format, from, at)) {
            return self.notify(TOO_FAR);
        }
        let is_kick = self.kicker.get() == Some(thrower);
        self.team_mate.set(None);
        self.act(&Command::ThrowTeammate(ThrowTeammate {
            thrower,
            teammate,
            x: at.column(),
            y: at.row(),
            mode: is_kick.then_some(TeamMateMode::Kick),
            swoop_facing: swoop_of(pick),
        }));
    }

    fn block_planned(&self, target: Option<PlayerId>) {
        let Some((attacker, defender)) = self.selected.get().zip(target) else {
            return;
        };
        let mut opened = None;
        self.show.rehearse(|m| {
            preview_block(m, attacker, defender)?;
            opened = m.log.iter().find_map(|event| {
                if let Event::BlockDialog(dialog) = event {
                    Some((dialog.analysis.dice_count, dialog.analysis.is_uphill))
                } else {
                    None
                }
            });
            Ok(())
        });
        self.deselect_player();
        if let Some((num_dice, is_uphill)) = opened {
            self.show.tell(&Event::RollBlockDice(RollBlockDice {
                attacker,
                defender,
                num_dice,
                is_attacker_choice: !is_uphill,
                rush_accepted: Some(true),
            }));
        }
    }

    pub(super) async fn finish_with(&self, finish: PlanFinish, click: Click) {
        let Some(player) = self.selected.get() else {
            return;
        };
        let at = click.square;
        let (x, y) = (at.column(), at.row());
        match finish.kind {
            FinishKind::Pass => self.pass_to(click, finish.pick),
            FinishKind::Handoff => self.hand_off_to(click),
            FinishKind::Bomb if click.player == Some(player) => {}
            FinishKind::Bomb => {
                let thrower = player;
                self.act(&Command::ThrowBomb(ThrowBomb { thrower, x, y }));
            }
            FinishKind::Block => self.block_planned(click.player),
            FinishKind::Foul => self.foul_at(player, at).await,
            FinishKind::ThrowTeamMate => self.throw_team_mate_at(at, finish.pick),
        }
    }

    fn facing_towards(&self, square: Square) -> Option<(PlayerId, Square)> {
        let player = self.selected.get()?;
        let from = self.show.live().find(player)?.at?;
        Some((player, square.minus(from).direction()))
    }

    fn click_punt_facing(&self, square: Square) {
        let towards = self.facing_towards(square);
        if let Some((player, facing)) = towards.filter(|(_, facing)| *facing != Square::new(0, 0)) {
            self.act(&Command::Punt(Punt {
                player,
                x: facing.column(),
                y: facing.row(),
            }));
        }
    }

    fn click_swing_facing(&self, square: Square) {
        let Some((player, facing)) = self.facing_towards(square) else {
            return;
        };
        if facing == Square::new(0, 0) {
            return self.notify("Click a square in the direction to swing.");
        }
        self.act(&Command::BallAndChain(BallAndChain {
            player,
            x: facing.column(),
            y: facing.row(),
        }));
    }

    fn standing_opponent_beside(&self, target: Option<PlayerId>) -> Option<(PlayerId, PlayerId)> {
        let game = self.show.live();
        let (attacker, target) = (game.find(self.selected.get()?)?, game.find(target?)?);
        let is_beside = attacker
            .at
            .zip(target.at)
            .is_some_and(|(from, to)| from.is_beside(to));
        (is_beside && is_standing_opponent(attacker, target)).then_some((attacker.id, target.id))
    }

    fn click_multiple_block_target(&self, target: Option<PlayerId>) {
        let Some((attacker, target)) = self.standing_opponent_beside(target) else {
            return self.notify("Select an adjacent Standing opponent.");
        };
        let Some(first) = self.first_target.get() else {
            self.first_target.set(Some(target));
            return self
                .notify("First target selected — choose a different adjacent opponent.");
        };
        if first == target {
            return;
        }
        self.act(&Command::MultipleBlock(MultipleBlock {
            attacker,
            defender1: first,
            defender2: target,
        }));
        self.first_target.set(None);
    }

    fn click_special_target(&self, mode: Action, target: Option<PlayerId>) {
        if target.is_some() && target == self.selected.get() {
            return;
        }
        let Some((attacker, defender)) = self.standing_opponent_beside(target) else {
            return self.notify("Target must be an adjacent Standing opponent!");
        };
        let direct = BlockReplacement::from_word(mode.word());
        let kind = self.replacement.get().or(direct);
        self.act(&attack(kind, attacker, defender));
    }

    fn pick_team_mate(&self, mate: &Player) {
        let is_new = self.team_mate.replace(Some(mate.id)) != Some(mate.id);
        if let Some(finish) = self.finish.get().filter(|_| is_new) {
            self.finish.set(Some(PlanFinish {
                pick: FinishPick::Plain,
                ..finish
            }));
        }
        if self.step.get() != Some(StepId::Throw) {
            self.step.set(Some(StepId::Throw));
            self.show_steps();
        }
        self.preview_aim();
        self.notify(format!(
            "Aim {}'s throw — click a Quick/Short-range square.",
            mate.name()
        ));
    }

    fn click_team_mate(&self, click: Click) -> bool {
        let game = self.show.live();
        let thrower = self.selected.get().and_then(|thrower| game.find(thrower));
        let thrower = thrower.map(|thrower| self.planned_actor(thrower));
        let from = thrower.as_ref().and_then(|thrower| thrower.at);
        let held = self.team_mate.get().and_then(|mate| game.find(mate)?.at);
        if !held.is_some_and(|at| within_one(from, at)) {
            self.team_mate.set(None);
        }
        let mate = click.player.and_then(|mate| game.find(mate)).zip(thrower);
        let mate = mate.filter(|(mate, thrower)| {
            within_one(from, click.square) && is_throwable_mate(thrower, mate)
        });
        if let Some((mate, _)) = mate {
            self.pick_team_mate(mate);
            return true;
        }
        let must_pick = self.step.get() == Some(StepId::Throw) && self.team_mate.get().is_none();
        if must_pick {
            self.notify("Select an adjacent Right Stuff team-mate (ST 3 or less)!");
        }
        must_pick
    }

    fn click_foul_target(&self, click: Click) -> bool {
        let is_aiming = self.step.get() == Some(StepId::Foul) || click.player.is_some();
        if is_aiming {
            self.notify("Target must be Prone or Stunned!");
        }
        is_aiming
    }

    fn click_aiming_step(&self, mode: Action, click: Click) -> bool {
        let is_at = |step| self.step.get() == Some(step);
        if mode == Action::Punt && is_at(StepId::Punt) {
            self.click_punt_facing(click.square);
        } else if mode == Action::MultipleBlock && is_at(StepId::MultipleBlock) {
            self.click_multiple_block_target(click.player);
        } else if mode == Action::BallAndChain && is_at(StepId::Swing) {
            self.click_swing_facing(click.square);
        } else if mode == Action::Move && is_at(StepId::LeaveBall) {
            self.drop_ball_at(click);
        } else {
            return false;
        }
        true
    }

    pub(super) fn click_step(&self, click: Click) -> bool {
        let Some(mode) = self.mode.get().filter(|_| self.has_selection()) else {
            return false;
        };
        if mode == Action::ThrowTeamMate {
            return self.click_team_mate(click);
        }
        if mode == Action::Foul {
            return self.click_foul_target(click);
        }
        let is_replaced = mode == Action::Blitz && self.replacement.get().is_some();
        if (is_special(mode) || is_replaced) && self.step.get() == Some(StepId::Target) {
            self.click_special_target(mode, click.player);
            return true;
        }
        self.click_aiming_step(mode, click)
    }
}
