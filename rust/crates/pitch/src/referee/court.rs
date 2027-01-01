use alloc::{rc::Rc, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::{
    events::{Event, PitchCue},
    ids::TeamId,
    square::Square,
};

use super::{
    actor::{Actor, Costume, Fade, Hand, Trip},
    clips::{BAG, Clip, beat},
    coach, goblin,
    marks::{burst, toss, whistle_lines},
    official,
    spots::{Spots, aside},
};
use crate::{
    figures::facing_for_step,
    players::PlayerSprite,
    show::Show,
    stage::{Ease, Node, Playing, Point, Prop, TextureId, Tween},
    tasks::Stopped,
};

const COMES_MS: f64 = 1200.0;
const COACH_COMES_MS: f64 = 1500.0;
const HIT_MS: f64 = 310.0;
const KNOCKED: f64 = 13.0;
const GRAB: f64 = 40.0;
const HAUL: f64 = 92.0;
const GOBLIN_RUN: f64 = 96.0;
const HAUL_MS: f64 = 1500.0;
const FADE_MS: f64 = 220.0;
const SCALE: f64 = 0.5;

type Moved = Result<(), Stopped>;

pub(super) struct Court {
    show: Show,
    texture: TextureId,
    spots: Spots,
    team: TeamId,
    player: Rc<PlayerSprite>,
    referee: Rc<Actor>,
    coach: RefCell<Option<Rc<Actor>>>,
    bag: Cell<Option<Node>>,
    goblins: RefCell<Vec<Rc<Actor>>>,
}

fn haul(from: Point, hand: Hand) -> Trip {
    Trip {
        to: aside(from, hand, (HAUL, 0.0)),
        ms: beat(HAUL_MS),
        fade: Fade::Out,
    }
}

impl Court {
    pub(super) fn open(
        show: &Show,
        texture: TextureId,
        (player, team, spots): (Rc<PlayerSprite>, TeamId, Spots),
    ) -> Rc<Self> {
        let costume = Costume {
            who: official::WHO,
            texture,
            kit: None,
        };
        let start = (spots.referee_wings(), spots.hand);
        Rc::new(Self {
            referee: Actor::enter(show, costume, start),
            show: show.clone(),
            texture,
            spots,
            team,
            player,
            coach: RefCell::default(),
            bag: Cell::default(),
            goblins: RefCell::default(),
        })
    }

    pub(super) fn squares(&self) -> [Square; 3] {
        self.spots.squares()
    }

    async fn beat(&self, ms: f64) {
        self.show.stage().wait(beat(ms)).await;
    }

    fn cue(&self, cue: PitchCue) {
        self.show.tell(&Event::PitchCue(cue));
    }

    pub(super) async fn show_red_card(&self) -> Moved {
        let comes = Trip {
            to: self.spots.referee,
            ms: beat(COMES_MS),
            fade: Fade::In,
        };
        self.referee.go(&official::COMES, comes).await?;
        if let Some(facing) = facing_for_step(self.spots.player, self.spots.referee) {
            self.player.set_facing(facing);
        }
        let shown = self.referee.act(&official::WHISTLE);
        self.beat(100.0).await;
        self.cue(PitchCue::Whistle);
        whistle_lines(self.show.stage(), self.referee.head());
        shown.await
    }

    async fn bring_coach(&self) -> Result<Rc<Actor>, Stopped> {
        let here = self.coach.borrow().clone();
        if let Some(coach) = here {
            return Ok(coach);
        }
        let costume = Costume {
            who: coach::WHO,
            texture: self.texture,
            kit: Some(self.show.kit_of(self.team)),
        };
        let start = (self.spots.coach_wings(), self.spots.hand);
        let coach = Actor::enter(&self.show, costume, start);
        self.coach.replace(Some(Rc::clone(&coach)));
        let comes = Trip {
            to: self.spots.coach,
            ms: beat(COACH_COMES_MS),
            fade: Fade::In,
        };
        let arrives = coach.go(&coach::COMES, comes);
        self.beat(COACH_COMES_MS - 250.0).await;
        self.referee.act(&official::LISTEN);
        arrives.await?;
        Ok(coach)
    }

    pub(super) async fn argue(&self) -> Moved {
        let coach = self.bring_coach().await?;
        coach.act(&coach::ARGUE).await
    }

    pub(super) async fn answer(&self, is_swayed: bool) -> Moved {
        let coach = self.bring_coach().await?;
        if is_swayed {
            let relents = self.referee.act(&official::RELENT);
            self.beat(1400.0).await;
            self.celebrate(&coach);
            relents.await?;
            self.beat(500.0).await;
            return Ok(());
        }
        let refuses = self.referee.act(&official::AGAIN);
        self.beat(450.0).await;
        coach.act(&coach::DESPAIR).await?;
        refuses.await
    }

    fn celebrate(&self, coach: &Rc<Actor>) {
        let cheers = Trip {
            to: coach.position(),
            ms: beat(2.0 * 1400.0),
            fade: Fade::None,
        };
        coach.go(&coach::CHEER, cheers);
        let cheer = Rc::clone(&self.player).play_celebrate_animation();
        self.show.stage().spawn_for(self.player.node(), cheer);
    }

    pub(super) async fn offer_bribe(&self) -> Moved {
        let coach = self.bring_coach().await?;
        coach.act(&coach::OFFER).await
    }

    pub(super) async fn take_bribe(&self) -> Moved {
        let coach = self.bring_coach().await?;
        let pockets = self.referee.act(&official::POCKET);
        self.beat(1880.0).await;
        coach.act(&coach::GAVE);
        self.beat(1400.0).await;
        self.celebrate(&coach);
        pockets.await
    }

    async fn swing(&self, clip: &'static Clip, to: Point) -> Playing {
        let lunge = Trip {
            to,
            ms: beat(250.0),
            fade: Fade::None,
        };
        let swings = self.referee.go(clip, lunge);
        self.beat(HIT_MS).await;
        self.cue(PitchCue::Contact);
        swings
    }

    fn drop_bag(&self, from: Point) {
        let stage = self.show.stage();
        let bag = stage.sprite(stage.world(), self.texture, BAG);
        stage.set_scale(bag, SCALE);
        self.bag.set(Some(bag));
        let lies = aside(self.spots.referee, self.spots.hand, (18.0, 12.0));
        toss(stage, bag, (from, lies));
    }

    pub(super) async fn punch(self: Rc<Self>) -> Moved {
        let coach = self.bring_coach().await?;
        self.referee.act(&official::INSULTED).await?;
        let beside = self.spots.beside_coach();
        let first = self.swing(&official::PUNCH, beside).await;
        let coach_falls = self.fell_coach(&coach);
        first.await?;
        let beside = self.spots.beside_player();
        let second = self.swing(&official::TURN, beside).await;
        self.fell_player().await?;
        second.await?;
        self.referee.act(&official::DUST);
        coach_falls.await?;
        self.drag_both_off(coach).await
    }

    fn fell_coach(&self, coach: &Rc<Actor>) -> Playing {
        let hand = self.spots.hand;
        burst(self.show.stage(), coach.head());
        self.drop_bag(aside(coach.head(), hand, (-10.0, 18.0)));
        let falls = Trip {
            to: aside(self.spots.coach, hand, (KNOCKED, 0.0)),
            ms: beat(450.0),
            fade: Fade::None,
        };
        coach.go(&coach::FALL, falls)
    }

    async fn fell_player(&self) -> Moved {
        let player = &self.player;
        let at = player.position();
        let head = Point::new(at.x, at.y + player.head_offset());
        burst(self.show.stage(), head);
        let down = aside(at, self.spots.hand, (-KNOCKED, 0.0));
        Rc::clone(player).knock_over(down).await
    }

    async fn drag_both_off(self: Rc<Self>, coach: Rc<Actor>) -> Moved {
        let (stage, hand) = (self.show.stage(), self.spots.hand);
        let this = Rc::clone(&self);
        let hauled = stage.spawn(async move {
            let lies = coach.position();
            let goblin = this.send_goblin((lies, hand)).await?;
            let drags = this.drag(&goblin, (lies, hand));
            let away = haul(lies, hand);
            coach.go(&coach::DRAGGED, away);
            drags.await
        });
        let player = &self.player;
        let (lies, other) = (player.position(), hand.other());
        let goblin = self.send_goblin((lies, other)).await?;
        let drags = self.drag(&goblin, (lies, other));
        self.slide_off(haul(lies, other));
        drags.await?;
        hauled.await;
        self.send_coach_home();
        player.set_visible(false);
        stage.set_alpha(player.node(), 1.0);
        Ok(())
    }

    fn slide_off(&self, Trip { to, ms, .. }: Trip) {
        let (stage, node) = (self.show.stage(), self.player.node());
        stage.tween(
            Tween::of(node)
                .to(Prop::X, to.x)
                .duration(ms)
                .ease(Ease::Linear),
        );
        let fade = Tween::of(node).to(Prop::Alpha, 0.0).duration(FADE_MS);
        stage.tween(fade.delay(ms - FADE_MS));
    }

    async fn send_goblin(&self, (lies, hand): (Point, Hand)) -> Result<Rc<Actor>, Stopped> {
        let grab = aside(lies, hand, (GRAB, 0.0));
        let costume = Costume {
            who: goblin::WHO,
            texture: self.texture,
            kit: Some(self.show.kit_of(self.team)),
        };
        let wings = aside(grab, hand, (GOBLIN_RUN, 0.0));
        let goblin = Actor::enter(&self.show, costume, (wings, hand.other()));
        self.goblins.borrow_mut().push(Rc::clone(&goblin));
        let dash = Trip {
            to: grab,
            ms: beat(820.0),
            fade: Fade::In,
        };
        goblin.go(&goblin::DASH, dash).await?;
        goblin.set_hand(hand);
        goblin.act(&goblin::CROUCH).await?;
        Ok(goblin)
    }

    fn drag(&self, goblin: &Rc<Actor>, (lies, hand): (Point, Hand)) -> Playing {
        let grab = aside(lies, hand, (GRAB, 0.0));
        let drags = goblin.go(&goblin::DRAG, haul(grab, hand));
        self.dismiss(goblin, drags.clone());
        drags
    }

    fn dismiss(&self, actor: &Rc<Actor>, goes: Playing) {
        let actor = Rc::clone(actor);
        self.show.stage().spawn(async move {
            let result = goes.await;
            actor.leave();
            result
        });
    }

    fn walk_off(&self, actor: &Rc<Actor>, (clip, to): (&'static Clip, Point)) {
        let goes = actor.go(
            clip,
            Trip {
                to,
                ms: beat(COMES_MS),
                fade: Fade::Out,
            },
        );
        self.dismiss(actor, goes);
    }

    fn send_coach_home(&self) {
        if let Some(coach) = self.coach.take() {
            coach.leave();
        }
    }

    fn send_goblins_home(&self) {
        for goblin in self.goblins.take() {
            goblin.leave();
        }
    }

    pub(super) fn close(&self) {
        self.send_goblins_home();
        let stage = self.show.stage();
        self.walk_off(&self.referee, (&official::GOES, self.spots.referee_wings()));
        if let Some(coach) = self.coach.take() {
            self.walk_off(&coach, (&coach::GOES, self.spots.coach_wings()));
        }
        if let Some(bag) = self.bag.take() {
            let fade = Tween::of(bag).to(Prop::Alpha, 0.0).duration(600.0);
            stage.tween(fade.then_destroy());
        }
    }

    pub(super) fn clear(&self) {
        self.referee.leave();
        self.send_coach_home();
        self.send_goblins_home();
        if let Some(bag) = self.bag.take() {
            self.show.stage().destroy(bag);
        }
    }
}
