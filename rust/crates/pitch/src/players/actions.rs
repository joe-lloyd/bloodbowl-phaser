use alloc::{collections::BTreeSet, rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{
    events::{
        BlockRollData, Event, FollowUpPrompt, FoulKick, PitchCue, PlayerKnockedDown, PlayerMoved,
        PlayerPushedIntoCrowd, PlayerStepStarted, PlayerThrowGesture, PushedBy,
    },
    ids::PlayerId,
    square::Square,
    state::{
        player::Player,
        words::{Phase, TeamMateMode},
    },
};

use super::{
    follow_up::FollowUpAnswer,
    motion::{CHAIN_PUSH_DELAY_MS, DodgeMotion, JumpStyle, jump_style_of},
    sprite::{Moved, PlayerSprite},
    squad::Players,
    throws::{LastThrown, awaits_landing, can_still_score},
};
use crate::{
    ground::Leave,
    show::{Show, on},
    stage::{Point, Prop, Tween},
    tasks::{Moment, Stopped, Task},
};

const HELD_PUSH_COLOR: u32 = 0x00ff_ff00;
const INTO_THE_CROWD_MS: f64 = 350.0;

type Sprite = Rc<PlayerSprite>;

pub(super) struct Actions {
    show: Show,
    players: Rc<Players>,
    follow_up: Rc<FollowUpAnswer>,
    barged: RefCell<BTreeSet<PlayerId>>,
    spilled: RefCell<BTreeSet<PlayerId>>,
    last_thrown: LastThrown,
}

enum Manner {
    Staggers,
    Flies,
    Loops,
    Jumps(JumpStyle),
    Runs(Option<DodgeMotion>),
}

struct Walk {
    moved: PlayerMoved,
    sprite: Sprite,
    path: Vec<Point>,
    played: Option<Moment>,
    shoved: Option<Task>,
    start: Start,
    rolled_before: Option<Task>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Start {
    Free,
    Pushed,
    Barged,
}

async fn once_played(played: Option<Moment>) {
    if let Some(played) = played {
        played.await;
    }
}

async fn move_sprite(sprite: Sprite, path: Vec<Point>, manner: Manner) -> Moved {
    match (manner, path.last().copied()) {
        (Manner::Staggers, Some(to)) => sprite.animate_stagger(to).await,
        (Manner::Staggers | Manner::Runs(_), None) => Ok(()),
        (Manner::Flies, _) => sprite.animate_throw(path).await,
        (Manner::Loops, _) => sprite.animate_loop(path).await,
        (Manner::Jumps(style), _) => sprite.animate_jump(path, style).await,
        (Manner::Runs(dodge), _) => sprite.animate_movement(path, dodge).await,
    }
}

macro_rules! act {
    ($actions:ident, $pattern:pat => $method:ident($argument:expr)) => {
        let this = Rc::clone($actions);
        on!($actions.show, Handlers, $pattern => {
            if this.is_acting() {
                this.$method($argument);
            }
        });
    };
}

impl Actions {
    pub(super) fn install(players: &Rc<Players>) {
        let show = players.show.clone();
        let actions = &Rc::new(Self {
            follow_up: FollowUpAnswer::new(&show),
            show,
            players: Rc::clone(players),
            barged: RefCell::default(),
            spilled: RefCell::default(),
            last_thrown: LastThrown::default(),
        });
        act!(actions, Event::PlayerMoved(moved) => handle_player_move(moved));
        act!(actions, Event::PlayerStepStarted(step) => start_step(step));
        act!(actions, Event::PlayerStepHeld(step) => hold_step(step.player));
        act!(actions, Event::PlayerThrowGesture(gesture) => show_gesture(gesture));
        act!(actions, Event::ThrowTeammateLanded(landed) => land_on_feet(landed.thrown));
        let this = Rc::clone(actions);
        on!(actions.show, Handlers, Event::FoulKick(kick) => this.kick_player_down(kick));
        act!(actions, Event::BlockDiceKept(kept) => throw_block(kept));
        act!(actions, Event::PlayerPushedIntoCrowd(push) => push_into_crowd(push));
        act!(actions, Event::PlayerKnockedDown(fallen) => knock_down(fallen));
        act!(actions, Event::PlayerStoodUp(risen) => stand_up(risen.player));
        act!(actions, Event::PuntDeclared(punt) => punt((punt.player, punt.direction.x)));
        let this = Rc::clone(actions);
        on!(actions.show, Handlers, Event::PlayerStatusChanged(player) => {
            this.change_status(player);
        });
    }

    fn is_acting(&self) -> bool {
        matches!(self.show.seen().phase, Phase::Kickoff | Phase::Play)
    }

    fn sprite(&self, player: PlayerId) -> Option<Sprite> {
        self.players.sprite(player)
    }

    fn dice_landed(&self) -> Task {
        let dice = self.show.playback().dice();
        self.show.stage().spawn(async move { dice.landed().await })
    }

    fn after_step(&self, sprite: &Sprite) -> Task {
        let (landed, sprite) = (self.dice_landed(), Rc::clone(sprite));
        self.show.stage().spawn(async move {
            landed.await;
            sprite.motion().await;
        })
    }

    fn change_status(self: &Rc<Self>, player: &Player) {
        let (id, is_placed) = (player.id, player.at.is_some());
        if self.last_thrown.is_lost(player) {
            self.last_thrown.forget(id);
            self.players.pitch.clear_ball_landing(Leave::Faded);
        }
        if self.players.in_crowd.borrow_mut().remove(&id).is_some() {
            self.settle(id);
            return;
        }
        match self.show.seen().phase {
            Phase::Play if is_placed => self.settle_later(id),
            Phase::Play => self.settle(id),
            Phase::Kickoff => {
                let (this, landed) = (Rc::clone(self), self.dice_landed());
                self.show.stage().spawn(async move {
                    landed.await;
                    this.catch_up_with(id);
                });
            }
            Phase::Touchdown | Phase::Halftime => self.catch_up_with(id),
            Phase::Setup | Phase::SandboxIdle | Phase::GameOver => {}
        }
    }

    fn catch_up_with(&self, id: PlayerId) {
        if let Some(sprite) = self.sprite(id) {
            sprite.update_status();
        }
        let game = self.show.seen();
        if game.find(id).is_none_or(|player| player.at.is_none()) {
            self.players.refresh_dugouts();
        }
    }

    fn settle(&self, id: PlayerId) {
        if let Some(sprite) = self.sprite(id) {
            let settled = self.after_step(&sprite);
            self.players.settle_player(id, settled);
        }
    }

    fn settle_later(&self, id: PlayerId) {
        let Some(sprite) = self.sprite(id) else {
            return;
        };
        let settled = self.after_step(&sprite);
        let players = Rc::clone(&self.players);
        self.show.stage().spawn(async move {
            settled.clone().await;
            players.settle_player(id, settled);
        });
    }

    fn stand_up(&self, player: PlayerId) {
        if let Some(sprite) = self.sprite(player) {
            sprite.update_status();
        }
    }

    fn knock_down(self: &Rc<Self>, fallen: &PlayerKnockedDown) {
        let Some(sprite) = self.sprite(fallen.player) else {
            return;
        };
        if self.last_thrown.forget(fallen.player) {
            self.land_on_face(&sprite);
            return;
        }
        if fallen.spill != Some(true) {
            let settled = self.after_step(&sprite);
            self.show.stage().spawn(async move {
                settled.await;
                sprite.update_status();
            });
            return;
        }
        self.spill(&sprite);
    }

    fn spill(self: &Rc<Self>, sprite: &Sprite) {
        let (this, landed) = (Rc::clone(self), self.dice_landed());
        let fallen = Rc::clone(sprite);
        sprite.move_next(async move {
            landed.await;
            let has_spilled = this.spilled.borrow_mut().remove(&fallen.id());
            if !has_spilled && !this.show.device().has_reduced_motion {
                let spill = DodgeMotion::spill(-fallen.head_offset());
                let here = Vec::from([fallen.position()]);
                let spilling = Rc::clone(&fallen);
                spilling.animate_movement(here, Some(spill)).await?;
            }
            fallen.update_status();
            Ok(())
        });
    }

    fn land_on_feet(self: &Rc<Self>, thrown: PlayerId) {
        self.last_thrown.forget(thrown);
        let Some(sprite) = self.sprite(thrown) else {
            return;
        };
        let (this, rolled, lander) = (Rc::clone(self), self.dice_landed(), Rc::clone(&sprite));
        sprite.move_next(async move {
            rolled.await;
            lander.land_on_feet().await?;
            this.players.pitch.clear_ball_landing(Leave::Landed);
            Ok(())
        });
    }

    fn land_on_face(self: &Rc<Self>, sprite: &Sprite) {
        let (this, landed, fallen) = (Rc::clone(self), self.dice_landed(), Rc::clone(sprite));
        let is_still = self.show.device().has_reduced_motion;
        sprite.move_next(async move {
            landed.await;
            this.players.pitch.clear_ball_landing(Leave::Landed);
            if !is_still {
                Rc::clone(&fallen).face_plant().await?;
            }
            fallen.update_status();
            Ok(())
        });
    }

    fn start_dodge(&self, moved: &PlayerMoved, sprite: &Sprite) -> Option<DodgeMotion> {
        if self.show.device().has_reduced_motion {
            return None;
        }
        let height = -sprite.head_offset();
        if moved.spill == Some(true) {
            self.spilled.borrow_mut().insert(moved.player);
            return Some(DodgeMotion::spill(height));
        }
        let dodge = moved.dodge.as_ref()?;
        if dodge.failed {
            self.spilled.borrow_mut().insert(moved.player);
        }
        self.players.pitch.set_path_behind_players(true);
        let marker = self.sprite(dodge.marker);
        if let Some(marker) = &marker {
            marker.swing(self.players.pitch.get_pixel_position(moved.from));
        }
        let marker = marker.map(|marker| marker.position());
        Some(DodgeMotion::past(marker, dodge.failed.then_some(height)))
    }

    fn shove(self: &Rc<Self>, (from, pushed): (Square, &PushedBy), played: Option<Moment>) -> Task {
        let blocker = self.sprite(pushed.by).filter(|_| pushed.blocked);
        let Some(blocker) = blocker else {
            let (landed, show) = (self.dice_landed(), self.show.clone());
            return self.show.stage().spawn(async move {
                landed.await;
                once_played(played).await;
                show.stage().wait(CHAIN_PUSH_DELAY_MS).await;
            });
        };
        let target = self.players.pitch.get_pixel_position(from);
        let (dice, barging) = (self.show.playback().dice(), Rc::clone(&blocker));
        blocker.move_next(async move {
            dice.landed().await;
            once_played(played).await;
            barging.barge(target).await;
            Ok(())
        });
        self.barged.borrow_mut().insert(pushed.by);
        let (this, by, contact) = (Rc::clone(self), pushed.by, blocker.motion());
        self.show.stage().spawn(async move {
            contact.await;
            this.barged.borrow_mut().remove(&by);
        })
    }

    fn pixel_path(&self, moved: &PlayerMoved, start: Start) -> Vec<Point> {
        let path = moved.path.as_deref().unwrap_or_default();
        let steps = match path {
            [first, rest @ ..]
                if *first == moved.from && !rest.is_empty() && start == Start::Barged =>
            {
                rest
            }
            [..] => path,
        };
        let pitch = &self.players.pitch;
        let steps = steps.iter();
        steps.map(|step| pitch.get_pixel_position(*step)).collect()
    }

    fn acknowledge(&self, moved: &PlayerMoved) {
        if let Some(id) = &moved.presentation_id {
            self.show.acknowledge(id);
        }
    }

    fn handle_player_move(self: &Rc<Self>, moved: &PlayerMoved) {
        self.last_thrown.note(moved);
        let played = self.hold_push(moved);
        let Some(sprite) = self.sprite(moved.player) else {
            self.players.refresh_dugouts();
            self.acknowledge(moved);
            return;
        };
        if moved.path.as_ref().is_none_or(Vec::is_empty) {
            let (this, moved) = (Rc::clone(self), moved.clone());
            sprite.move_next(async move {
                this.players.refresh_dugouts();
                this.acknowledge(&moved);
                Ok(())
            });
            return;
        }
        let walk = self.plan_walk((moved, &sprite), played);
        let (this, queued) = (Rc::clone(self), sprite.queue_move());
        sprite.move_next(async move {
            let moved = this.walk(walk).await?;
            drop(queued);
            this.arrive(&moved);
            Ok(())
        });
    }

    fn plan_walk(
        self: &Rc<Self>,
        (moved, sprite): (&PlayerMoved, &Sprite),
        played: Option<Moment>,
    ) -> Walk {
        let has_barged = self.barged.borrow_mut().remove(&moved.player);
        let is_shoved = !self.show.device().has_reduced_motion && sprite.can_stagger();
        let pushed = moved.pushed.as_ref().filter(|_| is_shoved);
        let shoved = pushed.map(|pushed| {
            sprite.await_shove();
            self.shove((moved.from, pushed), played.clone())
        });
        let start = if has_barged {
            Start::Barged
        } else if moved.pushed.is_some() {
            Start::Pushed
        } else {
            Start::Free
        };
        Walk {
            path: self.pixel_path(moved, start),
            rolled_before: (start == Start::Free).then(|| self.dice_landed()),
            start,
            moved: moved.clone(),
            sprite: Rc::clone(sprite),
            played,
            shoved,
        }
    }

    async fn wait_for_turn(&self, walk: &mut Walk) {
        if let Some(landed) = walk.rolled_before.take() {
            landed.await;
        } else if walk.start == Start::Pushed {
            let dice = self.show.playback().dice();
            dice.landed().await;
        }
        once_played(walk.played.take()).await;
        if let Some(shoved) = walk.shoved.clone() {
            shoved.await;
        }
    }

    fn manner_of(&self, walk: &Walk) -> Manner {
        let Walk { moved, sprite, .. } = walk;
        let dodge = self.start_dodge(moved, sprite);
        let game = self.show.seen();
        let jumper = game
            .find(moved.player)
            .filter(|_| moved.jumped == Some(true));
        let is_thrown = moved.thrown == Some(true);
        if is_thrown {
            self.players.pitch.mark_ball_landing(moved.to);
        }
        if walk.shoved.is_some() {
            Manner::Staggers
        } else if is_thrown && can_still_score(&game, moved) {
            Manner::Loops
        } else if is_thrown {
            Manner::Flies
        } else if let Some(jumper) = jumper {
            Manner::Jumps(jump_style_of(jumper))
        } else {
            Manner::Runs(dodge)
        }
    }

    async fn walk(&self, mut walk: Walk) -> Result<PlayerMoved, Stopped> {
        self.wait_for_turn(&mut walk).await;
        let pushed = walk.moved.pushed.as_ref();
        if pushed.is_some_and(|pushed| pushed.blocked) {
            self.show.tell(&Event::PitchCue(PitchCue::Contact));
        }
        let manner = self.manner_of(&walk);
        let hangs = awaits_landing(&self.show.seen(), &walk.moved);
        move_sprite(Rc::clone(&walk.sprite), walk.path, manner).await?;
        if !hangs {
            walk.sprite.land_on_feet().await?;
            self.forget_landing(&walk.moved);
        }
        Ok(walk.moved)
    }

    fn forget_landing(&self, moved: &PlayerMoved) {
        if moved.thrown == Some(true) {
            self.players.pitch.clear_ball_landing(Leave::Landed);
        }
    }

    fn arrive(&self, moved: &PlayerMoved) {
        if moved.dodge.is_some() {
            self.players.pitch.set_path_behind_players(false);
        }
        self.players.refresh_dugouts();
        self.acknowledge(moved);
    }

    fn hold_push(&self, moved: &PlayerMoved) -> Option<Moment> {
        let played = self.follow_up.plays_after(moved.awaits_follow_up);
        let pitch = &self.players.pitch;
        let held = |_: &Moment| pitch.highlight_square(moved.to, HELD_PUSH_COLOR);
        if let (Some(chosen), Some(played)) = (played.as_ref().and_then(held), played.clone()) {
            let stage = self.show.stage().clone();
            self.show.stage().spawn(async move {
                played.await;
                stage.destroy(chosen);
            });
        }
        if let Some(asked) = &moved.follow_up {
            self.show.tell(&Event::FollowUpPrompt(FollowUpPrompt {
                attacker: asked.attacker,
                target: asked.target,
                repeat: Some(true),
            }));
        }
        played
    }

    fn start_step(&self, step: &PlayerStepStarted) {
        let Some(sprite) = self.sprite(step.player) else {
            return;
        };
        if self.show.device().has_reduced_motion {
            return;
        }
        let toward = self.players.pitch.get_pixel_position(step.to);
        let (landed, queued) = (self.dice_landed(), sprite.queue_move());
        let leaning = Rc::clone(&sprite);
        sprite.move_next(async move {
            landed.await;
            leaning.lean_toward(toward).await?;
            drop(queued);
            Ok(())
        });
    }

    fn hold_step(&self, player: PlayerId) {
        if let Some(sprite) = self.sprite(player) {
            let (landed, held) = (self.dice_landed(), Rc::clone(&sprite));
            sprite.move_next(async move {
                landed.await;
                held.step_back().await
            });
        }
    }

    fn show_gesture(&self, gesture: &PlayerThrowGesture) {
        if let Some(sprite) = self.sprite(gesture.player) {
            let direction = f64::from(gesture.dir);
            match gesture.mode {
                TeamMateMode::Kick => sprite.animate_kick_gesture(direction),
                TeamMateMode::Throw => sprite.animate_throw_gesture(direction),
            }
        }
    }

    fn punt(&self, (player, direction): (PlayerId, i8)) {
        if let Some(sprite) = self.sprite(player) {
            sprite.animate_kick_gesture(f64::from(direction));
        }
    }

    fn kick_player_down(&self, kick: &FoulKick) {
        let (show, id) = (self.show.clone(), kick.presentation.clone());
        let pair = self.sprite(kick.player).zip(self.sprite(kick.target));
        let pair = pair.filter(|_| !show.device().has_reduced_motion);
        self.show.stage().spawn(async move {
            if let Some((fouler, victim)) = pair {
                show.playback().dice().landed().await;
                fouler.motion().await;
                let (contact, kicked) = fouler.foul_kick(victim.position());
                contact.await;
                show.tell(&Event::PitchCue(PitchCue::Contact));
                victim.jolt(fouler.position());
                kicked.await.unwrap_or_default();
            }
            show.acknowledge(&id);
        });
    }

    fn throw_block(&self, kept: &BlockRollData) {
        if let Some(attacker) = self.sprite(kept.attacker) {
            let defender = self.sprite(kept.defender);
            attacker.block(defender.map(|defender| defender.position()));
        }
    }

    fn push_into_crowd(self: &Rc<Self>, push: &PlayerPushedIntoCrowd) {
        let Some(sprite) = self.sprite(push.player) else {
            return;
        };
        self.players
            .in_crowd
            .borrow_mut()
            .insert(push.player, push.clone());
        let played = self.follow_up.plays_after(push.awaits_follow_up);
        if self.show.device().has_reduced_motion || !sprite.can_stagger() {
            self.fade_out(sprite, played);
            return;
        }
        self.stagger_off(&sprite, (push, played));
    }

    fn stagger_off(
        self: &Rc<Self>,
        sprite: &Sprite,
        (push, played): (&PlayerPushedIntoCrowd, Option<Moment>),
    ) {
        sprite.await_shove();
        let shoved = push
            .pushed
            .as_ref()
            .map(|by| self.shove((push.exit_square, by), played.clone()));
        let blocked = push.pushed.as_ref().is_some_and(|push| push.blocked);
        let to = self.players.pitch.get_pixel_position(push.into);
        let (dice, show) = (self.dice_landed(), self.show.clone());
        let (victim, queued) = (Rc::clone(sprite), sprite.queue_move());
        sprite.move_next(async move {
            dice.await;
            once_played(played).await;
            if let Some(shoved) = shoved {
                shoved.await;
            }
            if blocked {
                show.tell(&Event::PitchCue(PitchCue::Contact));
            }
            let result = victim.stagger_into_crowd(to).await;
            drop(queued);
            result
        });
    }

    fn fade_out(&self, sprite: Sprite, played: Option<Moment>) {
        let players = Rc::clone(&self.players);
        self.show.stage().spawn_for(sprite.node(), async move {
            once_played(played).await;
            let (stage, node) = (players.show.stage(), sprite.node());
            let fade = Tween::of(node).to(Prop::Alpha, 0.0);
            stage.tween(fade.duration(INTO_THE_CROWD_MS)).await?;
            sprite.set_visible(false);
            stage.set_alpha(node, 1.0);
            players.refresh_dugouts();
            Ok(())
        });
    }
}
