use alloc::{
    boxed::Box,
    collections::{BTreeMap, BTreeSet},
    rc::{Rc, Weak},
    vec::Vec,
};
use core::cell::RefCell;

use domain::{
    ids::{PlayerId, TeamId},
    rules::player_location::{PlayerBox, player_box_of},
    state::player::Player,
};

use super::{
    exits::{Exit, PitchExit, pitch_exit_for, play_pitch_exit},
    routes::{SidelineExit, pitch_exit_route},
};
use crate::{
    ground::{Bench, BenchBox, CrewRoom},
    iso::grid_point_to_pixel,
    playback::Drawing,
    players::{
        Cast, DugoutPose, Leaving, NO_HIT_AREA, PLAYER_HIT_AREA, PlayerSprite, Players,
        SQUARE_HIT_AREA, Stance, Start,
    },
    show::Show,
    stage::{Ease, Point, Prop, Size, Stroke, Tween},
    tasks::Moment,
};

const SLOT_MOVE_MS: f64 = 320.0;
const DIMMED: f64 = 0.5;
const BOXES: [(PlayerBox, BenchBox); 4] = [
    (PlayerBox::Reserves, BenchBox::Reserves),
    (PlayerBox::Ko, BenchBox::Ko),
    (PlayerBox::Casualty, BenchBox::Injured),
    (PlayerBox::SentOff, BenchBox::SentOff),
];

pub(super) struct Surroundings {
    pub(super) show: Show,
    pub(super) cast: Rc<Cast>,
    pub(super) players: Weak<Players>,
    pub(super) crew_room: Rc<CrewRoom>,
    pub(super) bench: Bench,
}

#[derive(Clone)]
struct Transit {
    place: PlayerBox,
    abort: Moment,
}

#[derive(Clone, Copy)]
struct Seat {
    at: Point,
    place: PlayerBox,
}

type Sprites = BTreeMap<PlayerId, Rc<PlayerSprite>>;

pub(super) struct Dugout {
    team: TeamId,
    around: Surroundings,
    sprites: RefCell<Sprites>,
    arrivals: RefCell<BTreeMap<PlayerId, (Leaving, PitchExit)>>,
    in_transit: RefCell<BTreeMap<PlayerId, Transit>>,
    sent_off: RefCell<BTreeSet<PlayerId>>,
}

const fn pose_in(place: PlayerBox) -> DugoutPose {
    match place {
        PlayerBox::Ko | PlayerBox::Casualty => DugoutPose::Lying,
        PlayerBox::Pitch | PlayerBox::Reserves | PlayerBox::SentOff => DugoutPose::Standing,
    }
}

impl Dugout {
    pub(super) fn new(team: TeamId, around: Surroundings) -> Rc<Self> {
        Rc::new(Self {
            team,
            around,
            sprites: RefCell::default(),
            arrivals: RefCell::default(),
            in_transit: RefCell::default(),
            sent_off: RefCell::default(),
        })
    }

    pub(super) const fn team(&self) -> TeamId {
        self.team
    }

    fn show(&self) -> &Show {
        &self.around.show
    }

    fn sprites(&self) -> Vec<Rc<PlayerSprite>> {
        self.sprites.borrow().values().cloned().collect()
    }

    fn is_in_transit(&self, player: PlayerId) -> bool {
        self.in_transit.borrow().contains_key(&player)
    }

    fn give_up_transits(&self) {
        let game = self.show().seen();
        self.in_transit.borrow_mut().retain(|id, transit| {
            let is_going_on = game
                .find(*id)
                .is_some_and(|player| player_box_of(player) == transit.place);
            if !is_going_on {
                transit.abort.fire();
            }
            is_going_on
        });
    }

    pub(super) fn refresh(self: &Rc<Self>) {
        self.give_up_transits();
        let sprites = self.sprites();
        let seen = sprites.iter().filter(|sprite| sprite.is_visible());
        let seen: BTreeSet<PlayerId> = seen.map(|sprite| sprite.id()).collect();
        for sprite in sprites {
            if !self.is_in_transit(sprite.id()) {
                sprite.set_visible(false);
            }
        }
        let game = self.show().seen();
        for (place, bench_box) in BOXES {
            let seats: Vec<Point> = self.around.bench.seats(bench_box).collect();
            let last = seats.last().copied();
            let mut seats = seats.into_iter().chain(last.into_iter().cycle());
            let players = self.around.players.upgrade();
            let squad = game.squad(self.team).filter(|player| {
                players
                    .as_ref()
                    .is_none_or(|players| !players.is_in_crowd(player.id))
            });
            for player in squad.filter(|player| player_box_of(player) == place) {
                if let Some(seat) = seats.next() {
                    let at = grid_point_to_pixel(seat.x, seat.y);
                    self.place(player, Seat { at, place }, &seen);
                }
            }
        }
    }

    pub(super) fn arrive_from(&self, player: &Player, leaving: Leaving) {
        let exit = pitch_exit_for(player.status);
        self.arrivals
            .borrow_mut()
            .insert(player.id, (leaving, exit));
    }

    fn place(self: &Rc<Self>, player: &Player, seat: Seat, seen: &BTreeSet<PlayerId>) {
        let arrival = self.arrivals.borrow_mut().remove(&player.id);
        if self.is_in_transit(player.id) {
            return;
        }
        if let Some(arrival) = arrival {
            return self.receive(player, seat, arrival);
        }
        let known = self.sprites.borrow().get(&player.id).cloned();
        let sprite = known.unwrap_or_else(|| self.create(player, seat.at));
        if seen.contains(&player.id) && sprite.position() != seat.at {
            let slide = Tween::of(sprite.node())
                .to(Prop::X, seat.at.x)
                .to(Prop::Y, seat.at.y);
            let slide = slide.duration(SLOT_MOVE_MS).ease(Ease::QuadInOut);
            self.show().stage().tween(slide);
        } else {
            sprite.set_position(seat.at);
        }
        self.mark_sent_off(&sprite, seat.place);
        sprite.set_dugout_pose(pose_in(seat.place), Start::Kept);
        sprite.set_visible(true);
    }

    fn receive(
        self: &Rc<Self>,
        player: &Player,
        seat: Seat,
        (leaving, exit): (Leaving, PitchExit),
    ) {
        let known = self.sprites.borrow().get(&player.id).cloned();
        let patient = known.unwrap_or_else(|| self.create(player, seat.at));
        self.mark_sent_off(&patient, seat.place);
        patient.set_visible(false);
        let transit = Transit {
            place: seat.place,
            abort: Moment::new(),
        };
        self.in_transit
            .borrow_mut()
            .insert(player.id, transit.clone());
        let this = Rc::clone(self);
        self.show().stage().spawn(async move {
            let Some(left) = leaving.await else {
                return;
            };
            if transit.abort.has_passed() {
                return;
            }
            patient.set_position(left.at);
            if let Some(facing) = left.lying {
                patient.set_facing(facing);
            }
            let pose = match exit {
                PitchExit::Walk => DugoutPose::Standing,
                PitchExit::KnockedOut | PitchExit::Injured | PitchExit::Dead => DugoutPose::Lying,
            };
            let start = match left.lying {
                Some(_) => Start::Kept,
                None => Start::Fresh,
            };
            patient.set_dugout_pose(pose, start);
            patient.set_visible(true);
            this.leave_pitch(&patient, (left.at, seat.at), (exit, transit.abort));
        });
    }

    fn leave_pitch(
        self: &Rc<Self>,
        patient: &Rc<PlayerSprite>,
        (from, to): (Point, Point),
        (exit, abort): (PitchExit, Moment),
    ) {
        let route = pitch_exit_route(
            from,
            to,
            &SidelineExit {
                terrain: self.show().seen().format.layout,
                gate_x: self.around.bench.gate_x,
            },
        );
        let journey = Exit {
            show: self.show().clone(),
            crew_room: Rc::clone(&self.around.crew_room),
            sprite: Rc::clone(patient),
            route,
            manner: exit,
            kit: self.show().kit_of(self.team),
            abort,
        };
        let this = Rc::clone(self);
        let depart = move || {
            let show = this.show().clone();
            show.stage()
                .spawn(async move { this.bring_home(journey).await });
        };
        if exit == PitchExit::Walk {
            return depart();
        }
        let stage = self.show().stage().clone();
        self.show().playback().depart_pitch(move |delay| {
            if delay > 0.0 {
                stage.after(delay, depart);
            } else {
                depart();
            }
        });
    }

    async fn bring_home(self: &Rc<Self>, journey: Exit) {
        let (patient, abort) = (Rc::clone(&journey.sprite), journey.abort.clone());
        play_pitch_exit(journey).await;
        if !abort.has_passed() {
            self.in_transit.borrow_mut().remove(&patient.id());
            patient.set_facing(self.around.bench.facing);
            self.refresh();
        }
    }

    fn mark_sent_off(&self, sprite: &PlayerSprite, place: PlayerBox) {
        let is_new = place == PlayerBox::SentOff && self.sent_off.borrow_mut().insert(sprite.id());
        if is_new {
            let stage = self.show().stage();
            let card = stage.rectangle(sprite.node(), Size::new(11.0, 15.0));
            stage.set_position(card, 14.0, sprite.head_offset() + 4.0);
            stage.set_fill_style(card, 0x00d0_021b, 1.0);
            stage.set_stroke_style(card, Stroke::new(1.5, 0x00ff_ffff, 0.95));
            stage.set_angle(card, -10.0);
        }
    }

    fn create(&self, player: &Player, at: Point) -> Rc<PlayerSprite> {
        let facing = self.around.bench.facing;
        let sprite = self.around.cast.enter(player, Stance { at, facing });
        sprite.set_hit_area(PLAYER_HIT_AREA);
        self.show().stage().set_draggable(sprite.node());
        self.sprites
            .borrow_mut()
            .insert(player.id, Rc::clone(&sprite));
        sprite
    }

    pub(super) fn open_placement(&self) {
        for sprite in self.sprites() {
            sprite.set_hit_area(SQUARE_HIT_AREA);
            self.show().stage().set_alpha(sprite.node(), 1.0);
        }
    }

    pub(super) fn end_placement(&self) {
        for sprite in self.sprites() {
            sprite.set_hit_area(PLAYER_HIT_AREA);
        }
    }

    pub(super) fn dim(&self) {
        for sprite in self.sprites() {
            sprite.set_hit_area(NO_HIT_AREA);
            self.show().stage().set_alpha(sprite.node(), DIMMED);
        }
    }

    pub(super) fn animate_celebration(&self) -> Drawing {
        let mut sprites = self.sprites();
        sprites.retain(|sprite| sprite.is_visible());
        let stage = self.show().stage();
        let cheers: Vec<_> = sprites
            .into_iter()
            .map(|sprite| stage.spawn_for(sprite.node(), sprite.play_celebrate_animation()))
            .collect();
        Box::pin(async move {
            for cheer in cheers {
                cheer.await;
            }
        })
    }
}
