use alloc::{format, rc::Rc, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::events::{Event, LoadProgress, PitchReady};
use domain::ids::TeamId;
use domain::json::Json;

use super::{
    backdrop::show_backdrop,
    benches::{Bench, Sideline as Side},
    canopy::{MIDDLE, Shelter, draw_shelter},
    crew::CrewRoom,
    crowd::{Act, Extra, crowd_of, shelter_spots},
    grounds::Grounds,
    terrace::{Entrance, Sideline},
    venue::VenueArt,
};
use crate::{
    iso::grid_point_to_pixel,
    show::{Show, on},
    stage::{
        Ease, Filter, FrameInfo, Node, Page, Point, Prop, Rect, Size, Stage, TextureId,
        TextureInfo, Tween,
    },
    tasks::Task,
};

const SHEET: &str = "/stadium/sidelines.webp";
const FRAME_PX: f64 = 80.0;
const COLUMNS: u32 = 12;
const ROWS: u32 = 4;
const TICK_MS: f64 = 95.0;
const CROWD_DEPTH: f64 = 0.1;
const SHELTER_DEPTH: f64 = 0.2;
const WATER_ALPHA: f64 = 0.53;
const CLOSED: f64 = 0.1;
const CLOSE_MS: f64 = 620.0;
const OPEN_MS: f64 = 420.0;

pub struct Scenery {
    show: Show,
    art: Rc<VenueArt>,
    crew_room: Rc<CrewRoom>,
    extras: Vec<Extra>,
    shelter: Cell<Option<Shelter>>,
    canopies: RefCell<Vec<Node>>,
    sidelines: Vec<Sideline>,
    backdrop: Task,
}

fn sheet_info(page: Page) -> TextureInfo {
    let frames = (0..ROWS * COLUMNS).map(|index| {
        let corner = Point::new(
            f64::from(index % COLUMNS) * FRAME_PX,
            f64::from(index / COLUMNS) * FRAME_PX,
        );
        let cut = Rect::new(corner, Size::new(FRAME_PX, FRAME_PX));
        FrameInfo::whole(&format!("{index}"), cut)
    });
    TextureInfo {
        pages: Vec::from([page]),
        frames: frames.collect(),
    }
}

impl Scenery {
    #[must_use]
    pub fn new(show: &Show) -> Rc<Self> {
        let game = show.live();
        let art = Rc::new(VenueArt::of(&game, show.viewer().company));
        let crew_room = CrewRoom::new(show);
        let sides = game.teams.iter().zip(&art.benches);
        let sidelines = sides
            .filter(|(_, bench)| bench.sideline == Side::Terrace)
            .map(|(team, bench)| Sideline::build(show, &crew_room, (team, bench)));
        let scenery = Rc::new(Self {
            sidelines: sidelines.collect(),
            backdrop: show_backdrop(show, &art),
            extras: crowd_of(&art, game.format.layout),
            show: show.clone(),
            crew_room,
            art,
            shelter: Cell::default(),
            canopies: RefCell::default(),
        });
        if !show.device().has_reduced_motion {
            show.stage().spawn(Rc::clone(&scenery).animate_ground());
        }
        let this = Rc::clone(&scenery);
        on!(show, Venue, Event::PitchWeather(weather) => {
            this.change_shelter(weather.shelter.as_deref().and_then(Shelter::from_word));
        });
        scenery
    }

    #[must_use]
    pub fn benches(&self) -> &[Bench] {
        &self.art.benches
    }

    #[must_use]
    pub const fn crew_room(&self) -> &Rc<CrewRoom> {
        &self.crew_room
    }

    #[must_use]
    pub fn is_crew(&self, node: Node) -> bool {
        self.crew_info(node).is_some()
    }

    pub(crate) fn crew_info(&self, node: Node) -> Option<&Json> {
        let mut staff = self.sidelines.iter().flat_map(|side| &side.crew);
        staff
            .find(|(figure, _)| *figure == node)
            .map(|(_, data)| data)
    }

    pub(crate) fn crew_of(&self, team: TeamId) -> impl Iterator<Item = Node> {
        let sides = self.sidelines.iter().filter(move |side| side.team == team);
        sides.flat_map(|side| side.crew.iter().map(|(node, _)| *node))
    }

    pub(crate) fn entrance(&self, team: TeamId) -> Option<Entrance> {
        let side = self.sidelines.iter().find(|side| side.team == team);
        side.map(|side| side.entrance)
    }

    #[must_use]
    pub fn grounds(&self) -> Grounds {
        let layout = self.show.live().format.layout;
        let (cols, rows) = (f64::from(layout.cols), f64::from(layout.rows));
        let sidelines = self.sidelines.iter();
        Grounds {
            world: self.art.picture,
            corners: [(0.0, 0.0), (cols, 0.0), (0.0, rows), (cols, rows)]
                .map(|(x, y)| grid_point_to_pixel(x, y)),
            dugouts: self.art.benches.iter().map(Bench::bounds).collect(),
            sidelines: sidelines
                .flat_map(|sideline| sideline.corners.iter().copied())
                .collect(),
        }
    }

    pub async fn painted(self: Rc<Self>) {
        self.backdrop.clone().await;
    }

    pub fn announce(&self) {
        let progress = Json::Whole(1);
        self.show
            .tell(&Event::LoadProgress(LoadProgress { progress }));
        self.show.tell(&Event::PitchReady(PitchReady {
            pitch: self.art.name.into(),
            lighting: self.art.lighting.word().into(),
        }));
    }

    async fn animate_ground(self: Rc<Self>) {
        let sheet = self.show.files().picture(SHEET, Filter::Linear).await;
        let (Ok(page), false) = (sheet, self.extras.is_empty()) else {
            return;
        };
        self.animate_extras(page);
    }

    fn animate_extras(self: &Rc<Self>, page: Page) {
        let stage = self.show.stage();
        let texture = stage.add_texture("venue:crowd", sheet_info(page));
        let images: Vec<Node> = self
            .extras
            .iter()
            .map(|extra| Self::place_extra(stage, texture, extra))
            .collect();
        self.animate_frames(stage, images);
    }

    fn place_extra(stage: &Stage, texture: TextureId, extra: &Extra) -> Node {
        let image = stage.sprite(stage.world(), texture, &format!("{}", extra.frame(0)));
        stage.set_origin(image, 0.5, 0.88);
        stage.set_position(image, extra.at.x, extra.at.y);
        stage.set_scale(image, extra.scale);
        stage.set_depth(image, CROWD_DEPTH);
        if extra.act == Act::Water {
            stage.set_alpha(image, WATER_ALPHA);
        }
        image
    }

    fn animate_frames(self: &Rc<Self>, stage: &Stage, images: Vec<Node>) {
        let (this, mut tick) = (Rc::clone(self), 0);
        stage.every(TICK_MS, move || {
            tick += 1;
            for (image, extra) in images.iter().zip(&this.extras) {
                let frame = format!("{}", extra.frame(tick));
                this.show.stage().set_frame(*image, &frame);
            }
        });
    }

    fn change_shelter(&self, kind: Option<Shelter>) {
        if self.shelter.replace(kind) == kind {
            return;
        }
        for canopy in self.canopies.take() {
            self.fold(canopy);
        }
        if let Some(kind) = kind {
            self.open(kind);
        }
    }

    fn fold(&self, canopy: Node) {
        let stage = self.show.stage();
        stage.kill_tweens_of(canopy);
        if self.show.device().has_reduced_motion {
            return stage.destroy(canopy);
        }
        let fold = Tween::of(canopy)
            .to(Prop::Alpha, 0.0)
            .to(Prop::ScaleX, CLOSED);
        stage.tween(fold.duration(CLOSE_MS).then_destroy());
    }

    fn open(&self, kind: Shelter) {
        let (stage, is_sudden) = (self.show.stage(), self.show.device().has_reduced_motion);
        for spot in shelter_spots(&self.extras) {
            let canopy = stage.container(stage.world());
            let drawing = stage.graphics(canopy);
            stage.set_position(drawing, -MIDDLE, -MIDDLE);
            stage.draw(drawing, |pen| draw_shelter(pen, kind));
            stage.set_position(canopy, spot.at.x, spot.at.y);
            stage.set_depth(canopy, SHELTER_DEPTH);
            stage.set_scale(canopy, spot.scale);
            self.canopies.borrow_mut().push(canopy);
            if is_sudden {
                continue;
            }
            stage.set_scale_xy(canopy, CLOSED, spot.scale);
            stage.set_alpha(canopy, 0.0);
            let open = Tween::of(canopy)
                .to(Prop::ScaleX, spot.scale)
                .to(Prop::Alpha, 1.0)
                .delay(spot.delay)
                .duration(OPEN_MS);
            stage.tween(open.ease(Ease::SineOut));
        }
    }
}
