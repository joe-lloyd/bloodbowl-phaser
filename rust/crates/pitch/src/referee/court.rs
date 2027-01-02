use alloc::{rc::Rc, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::{
    events::{Event, PitchCue},
    ids::TeamId,
};

use super::{
    actor::{Actor, Costume, Fade, Run, Trip},
    clips::{BAG, Clip, beat},
    coach,
    drag::{Body, Fallen, time_for},
    goblin,
    marks::{burst, toss, whistle_lines},
    official,
    quarters::Quarters,
    route::Route,
    shots::Shots,
    spots::{Spots, aside},
};
use crate::{
    figures::facing_for_step,
    players::PlayerSprite,
    show::Show,
    stage::{Node, Playing, Point, Prop, TextureId, Tween},
    tasks::{Stopped, Task},
};

const RUN: (f64, f64) = (0.3, 2600.0);
const COMES_CLOSER_MS: f64 = 650.0;
const LISTENS_MS: f64 = 200.0;
const HIT_MS: f64 = 310.0;
const KNOCKED: f64 = 13.0;
const SCALE: f64 = 0.5;

type Moved = Result<(), Stopped>;

pub(super) struct Court {
    show: Show,
    texture: TextureId,
    spots: Spots,
    shots: Shots,
    quarters: Quarters,
    team: TeamId,
    player: Rc<PlayerSprite>,
    referee: Rc<Actor>,
    coach: RefCell<Option<Rc<Actor>>>,
    empty_seat: Cell<Option<Node>>,
    bag: Cell<Option<Node>>,
    goblins: RefCell<Vec<Rc<Actor>>>,
}

pub(super) struct Called {
    pub(super) player: Rc<PlayerSprite>,
    pub(super) team: TeamId,
    pub(super) spots: Spots,
    pub(super) shots: Shots,
    pub(super) quarters: Quarters,
}

impl Court {
    pub(super) fn open(show: &Show, texture: TextureId, called: Called) -> Rc<Self> {
        let Called {
            player,
            team,
            spots,
            shots,
            quarters,
        } = called;
        let costume = Costume {
            who: official::WHO,
            texture,
            kit: None,
        };
        let start = quarters.referee_comes(spots.referee).start();
        Rc::new(Self {
            referee: Actor::enter(show, costume, (start, spots.hand)),
            show: show.clone(),
            texture,
            spots,
            shots,
            quarters,
            team,
            player,
            coach: RefCell::default(),
            empty_seat: Cell::default(),
            bag: Cell::default(),
            goblins: RefCell::default(),
        })
    }

    async fn watch_run(&self, (route, ms): (&Route, f64)) {
        if ms > COMES_CLOSER_MS {
            self.shots.wide(&[route]);
            self.show.stage().wait(ms - COMES_CLOSER_MS).await;
        }
        self.shots.close();
    }

    async fn beat(&self, ms: f64) {
        self.show.stage().wait(beat(ms)).await;
    }

    fn cue(&self, cue: PitchCue) {
        self.show.tell(&Event::PitchCue(cue));
    }

    pub(super) async fn show_red_card(&self) -> Moved {
        let route = self.quarters.referee_comes(self.spots.referee);
        let ms = time_for(&route, RUN);
        let comes = self.referee.run(Run {
            gait: &official::RUN,
            route: route.clone(),
            ms,
            fade: Fade::In,
        });
        self.watch_run((&route, ms)).await;
        comes.await?;
        if let Some(facing) = facing_for_step(self.spots.player, self.spots.referee) {
            self.player.set_facing(facing);
        }
        let shown = self.referee.act(&official::WHISTLE);
        self.beat(100.0).await;
        self.cue(PitchCue::Whistle);
        whistle_lines(self.show.stage(), self.referee.head());
        shown.await
    }

    fn enter(&self, who: &'static str, at: Point) -> Rc<Actor> {
        let costume = Costume {
            who,
            texture: self.texture,
            kit: Some(self.show.kit_of(self.team)),
        };
        Actor::enter(&self.show, costume, (at, self.spots.hand))
    }

    async fn bring_coach(&self) -> Result<Rc<Actor>, Stopped> {
        let here = self.coach.borrow().clone();
        if let Some(coach) = here {
            return Ok(coach);
        }
        let route = self.quarters.coach_comes(self.team, self.spots.coach);
        let coach = self.enter(coach::WHO, route.start());
        self.coach.replace(Some(Rc::clone(&coach)));
        let ms = time_for(&route, RUN);
        let comes = coach.run(Run {
            gait: &coach::RUN,
            route: route.clone(),
            ms,
            fade: self.leave_seat(),
        });
        self.watch_run((&route, ms)).await;
        self.show
            .stage()
            .wait(ms.min(COMES_CLOSER_MS) - LISTENS_MS)
            .await;
        self.referee.act(&official::LISTEN);
        comes.await?;
        Ok(coach)
    }

    fn leave_seat(&self) -> Fade {
        let seat = self.quarters.seated_coach(self.team);
        self.empty_seat.set(seat);
        let Some(seat) = seat else {
            return Fade::In;
        };
        self.show.stage().set_visible(seat, false);
        Fade::None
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
        let falls = self.fell_coach(&coach);
        let coach = self.fallen_coach(coach);
        let coach_home = coach.home.clone();
        let coach_goes = self.have_dragged(coach, falls);
        first.await?;
        let player_goes = self.punch_player(&coach_home).await?;
        player_goes.await;
        self.player.set_visible(false);
        coach_goes.await;
        self.send_coach_home();
        Ok(())
    }

    async fn punch_player(&self, coach_home: &Route) -> Result<Task, Stopped> {
        let beside = self.spots.beside_player();
        let second = self.swing(&official::TURN, beside).await;
        let player = self.fallen_player();
        let player_home = player.home.clone();
        let player_goes = self.have_dragged(player, self.fell_player());
        second.await?;
        self.referee.act(&official::DUST);
        self.shots.wide(&[coach_home, &player_home]);
        Ok(player_goes)
    }

    fn fell_coach(&self, coach: &Rc<Actor>) -> Playing {
        let hand = self.spots.hand;
        burst(self.show.stage(), coach.head());
        self.drop_bag(aside(coach.head(), hand, (-10.0, 18.0)));
        let falls = Trip {
            to: self.coach_lies(),
            ms: beat(450.0),
        };
        coach.go(&coach::FALL, falls)
    }

    fn coach_lies(&self) -> Point {
        aside(self.spots.coach, self.spots.hand, (KNOCKED, 0.0))
    }

    fn player_lies(&self) -> Point {
        aside(self.spots.player, self.spots.hand, (-KNOCKED, 0.0))
    }

    fn fallen_coach(&self, coach: Rc<Actor>) -> Fallen {
        Fallen {
            body: Body::Coach(coach),
            feet: self.spots.hand.other().facing(),
            home: self.quarters.coach_dragged(self.team, self.coach_lies()),
        }
    }

    fn fallen_player(&self) -> Fallen {
        Fallen {
            body: Body::Player(Rc::clone(&self.player)),
            feet: self.spots.hand.facing(),
            home: self.quarters.player_dragged(self.team, self.player_lies()),
        }
    }

    fn fell_player(&self) -> impl Future<Output = Moved> + 'static {
        let player = &self.player;
        let at = player.position();
        let head = Point::new(at.x, at.y + player.head_offset());
        burst(self.show.stage(), head);
        Rc::clone(player).knock_over(self.player_lies())
    }

    fn have_dragged(&self, fallen: Fallen, falls: impl Future<Output = Moved> + 'static) -> Task {
        let stage = self.show.stage();
        let falls = stage.spawn(falls);
        let (goblin, dash) = self.send_goblin(&fallen);
        let show = self.show.clone();
        stage.spawn(async move {
            dash.await?;
            falls.await;
            fallen.haul(&show, Rc::clone(&goblin)).await?;
            goblin.leave();
            Ok(())
        })
    }

    fn send_goblin(&self, fallen: &Fallen) -> (Rc<Actor>, Playing) {
        let route = self.quarters.goblin_comes(self.team, fallen.grab());
        let goblin = self.enter(goblin::WHO, route.start());
        self.goblins.borrow_mut().push(Rc::clone(&goblin));
        let dash = Fallen::dash(&goblin, route);
        (goblin, dash)
    }

    fn walk_off(&self, actor: &Rc<Actor>, run: Run) -> Task {
        let (actor, goes) = (Rc::clone(actor), actor.run(run));
        self.show.stage().spawn(async move {
            let result = goes.await;
            actor.leave();
            result
        })
    }

    fn fill_seat(&self) {
        if let Some(seat) = self.empty_seat.take() {
            self.show.stage().set_visible(seat, true);
        }
    }

    fn send_coach_home(&self) {
        if let Some(coach) = self.coach.take() {
            coach.leave();
        }
        self.fill_seat();
    }

    fn send_goblins_home(&self) {
        for goblin in self.goblins.take() {
            goblin.leave();
        }
    }

    pub(super) fn close(self: Rc<Self>) {
        self.send_goblins_home();
        self.shots.step_back();
        self.walk_referee_off();
        if let Some(coach) = self.coach.take() {
            self.walk_coach_off(&coach);
        }
        let stage = self.show.stage();
        if let Some(bag) = self.bag.take() {
            let fade = Tween::of(bag).to(Prop::Alpha, 0.0).duration(600.0);
            stage.tween(fade.then_destroy());
        }
    }

    fn walk_referee_off(&self) {
        let route = self.quarters.referee_comes(self.referee.position()).back();
        let run = Run {
            gait: &official::RUN,
            ms: time_for(&route, RUN),
            route,
            fade: Fade::Out,
        };
        self.walk_off(&self.referee, run);
    }

    fn walk_coach_off(self: &Rc<Self>, coach: &Rc<Actor>) {
        let route = self.quarters.coach_comes(self.team, coach.position());
        let seat = self.empty_seat.get();
        let run = Run {
            gait: &coach::RUN,
            ms: time_for(&route, RUN),
            route: route.back(),
            fade: seat.map_or(Fade::Out, |_| Fade::None),
        };
        let (this, goes) = (Rc::clone(self), self.walk_off(coach, run));
        self.show.stage().spawn(async move {
            goes.await;
            this.fill_seat();
        });
    }

    pub(super) fn clear(&self) {
        self.shots.let_go();
        self.referee.leave();
        self.send_coach_home();
        self.send_goblins_home();
        if let Some(bag) = self.bag.take() {
            self.show.stage().destroy(bag);
        }
    }
}
