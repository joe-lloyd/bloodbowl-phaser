use alloc::{boxed::Box, format, rc::Rc};

use domain::{ids::TeamId, state::words::Venue, variants::Layout};

use super::venue::VenueArt;
use crate::{
    iso::grid_point_to_pixel,
    show::{Arrival, Show},
    stage::{Filter, Node, Page, Pen, Point, Rect, Stage, TextureInfo},
    tasks::Task,
};

const PICTURE_DEPTH: f64 = 0.0;
const DISTANCE_DEPTH: f64 = -1.0;
const DISTANCE_SCALE: f64 = 4.0;
const SEATS: f64 = 1.0;
const SHADOW: f64 = 2.0;
const SHADE: u32 = 0x0013_171f;
const SHADE_ALPHA: f64 = 0.12;
const PAIR: [&str; 2] = ["home", "away"];
const ARENA: [&str; 4] = ["north", "east", "south", "west"];

struct Backdrop {
    show: Show,
    art: Rc<VenueArt>,
    holder: Node,
}

fn shade_outside(pen: &mut Pen, (picture, pitch): (Rect, [Point; 4])) {
    let (left, top) = (picture.x, picture.y);
    let (right, bottom) = (picture.right(), picture.bottom());
    let corners = [(left, top), (right, top), (right, bottom), (left, bottom)];
    let [north_west, north_east, south_east, south_west] =
        corners.map(|(x, y)| Point::new(x, y));
    let [up, east, down, west] = pitch;
    for triangle in [
        [north_west, north_east, up],
        [north_east, east, up],
        [north_east, south_east, east],
        [south_east, down, east],
        [south_east, south_west, down],
        [south_west, west, down],
        [south_west, north_west, west],
        [north_west, up, west],
    ] {
        pen.fill_triangle(triangle);
    }
}

fn shade_off_pitch(stage: &Stage, holder: Node, (art, layout): (&VenueArt, &Layout)) {
    let shade = stage.graphics(holder);
    stage.set_depth(shade, SHADOW);
    let pitch = VenueArt::pitch_corners(layout);
    stage.draw(shade, |pen| {
        pen.fill_style(SHADE, SHADE_ALPHA);
        shade_outside(pen, (art.picture, pitch));
        for area in layout.off_pitch {
            let (left, right) = (f64::from(area.columns.min), f64::from(area.columns.max) + 1.0);
            let (top, bottom) = (f64::from(area.rows.min), f64::from(area.rows.max) + 1.0);
            pen.fill_points(
                &[(left, top), (right, top), (right, bottom), (left, bottom)]
                    .map(|(x, y)| grid_point_to_pixel(x, y)),
            );
        }
    });
}

impl Backdrop {
    fn fetch(&self, name: &str) -> Arrival<Page> {
        let (show, filter) = (self.show.clone(), Filter::Nearest);
        let paths = [&self.art.folder, &self.art.plain_folder]
            .map(|folder| format!("{folder}/{name}.webp"));
        Box::pin(async move {
            let [wanted, plain] = paths;
            match show.files().picture(&wanted, filter).await {
                Ok(page) => Ok(page),
                Err(_) if wanted != plain => show.files().picture(&plain, filter).await,
                Err(missing) => Err(missing),
            }
        })
    }

    fn put(&self, key: &str, page: Page) -> Node {
        let stage = self.show.stage();
        let texture = stage.add_texture(key, TextureInfo::image(page));
        let image = stage.image(self.holder, texture);
        stage.set_origin(image, 0.0, 0.0);
        stage.set_position(image, self.art.picture.x, self.art.picture.y);
        image
    }

    async fn paint_base(self: Rc<Self>) {
        if let Ok(base) = self.fetch("base").await {
            self.put("venue:base", base);
            let layout = self.show.live().format.layout;
            shade_off_pitch(self.show.stage(), self.holder, (&self.art, layout));
        }
    }

    async fn paint_seats(self: Rc<Self>, (name, team): (&'static str, TeamId)) {
        if let Ok(page) = self.fetch(name).await {
            let seats = self.put(&format!("venue:{name}"), page);
            let stage = self.show.stage();
            stage.set_depth(seats, SEATS);
            stage.set_tint(seats, self.show.kit_of(team).primary);
        }
    }

    async fn paint_distance(show: Show, art: Rc<VenueArt>) {
        let path = format!("{}/distance.webp", art.folder);
        let Ok(page) = show.files().picture(&path, Filter::Linear).await else {
            return;
        };
        let stage = show.stage();
        let texture = stage.add_texture("venue:distance", TextureInfo::image(page));
        let image = stage.image(stage.world(), texture);
        let picture = art.picture;
        stage.set_position(
            image,
            picture.x + picture.width / 2.0,
            picture.y + picture.height / 2.0,
        );
        stage.set_scale(image, DISTANCE_SCALE);
        stage.set_depth(image, DISTANCE_DEPTH);
    }
}

pub(super) fn show_backdrop(show: &Show, art: &Rc<VenueArt>) -> Task {
    let stage = show.stage();
    let holder = stage.container(stage.world());
    stage.set_depth(holder, PICTURE_DEPTH);
    let backdrop = Rc::new(Backdrop {
        show: show.clone(),
        art: Rc::clone(art),
        holder,
    });
    let base = stage.spawn(Rc::clone(&backdrop).paint_base());
    let game = show.live();
    let layers: &[&str] = if game.teams.len() > PAIR.len() { &ARENA } else { &PAIR };
    for part in layers.iter().copied().zip(game.team_ids()) {
        stage.spawn(Rc::clone(&backdrop).paint_seats(part));
    }
    if matches!(show.live().format.venue, Venue::Stadium | Venue::Deathbowl) {
        stage.spawn(Backdrop::paint_distance(show.clone(), Rc::clone(art)));
    }
    base
}
