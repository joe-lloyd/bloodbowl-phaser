use alloc::{boxed::Box, format, rc::Rc, string::String, vec::Vec};
use core::{cell::Cell, iter};

use domain::{ids::TeamId, state::words::Venue, variants::Layout};

use super::venue::VenueArt;
use crate::{
    iso::grid_point_to_pixel,
    show::{Arrival, Show},
    stage::{Filter, Node, Page, Pen, Point, Rect, Size, Stage, TextureInfo},
    tasks::{Moment, Task},
};

const PICTURE_DEPTH: f64 = 0.0;
const DISTANCE_DEPTH: f64 = -1.0;
const DISTANCE_SCALE: f64 = 4.0;
const SEATS: f64 = 1.0;
const SHADOW: f64 = 2.0;
const SHADE: u32 = 0x0013_171f;
const SHADE_ALPHA: f64 = 0.12;
const BASE: &str = "base";
const PAIR: [&str; 2] = ["home", "away"];
const ARENA: [&str; 4] = ["north", "east", "south", "west"];

fn key_of(name: &str) -> String {
    format!("venue:{name}")
}

struct Backdrop {
    show: Show,
    art: Rc<VenueArt>,
    holder: Node,
    seats: Vec<(&'static str, TeamId)>,
    flat: Cell<Option<Node>>,
}

struct Layers {
    holder: Node,
    work: Vec<Task>,
}

fn shade_outside(pen: &mut Pen, (picture, pitch): (Rect, [Point; 4])) {
    let (left, top) = (picture.x, picture.y);
    let (right, bottom) = (picture.right(), picture.bottom());
    let corners = [(left, top), (right, top), (right, bottom), (left, bottom)];
    let [north_west, north_east, south_east, south_west] = corners.map(|(x, y)| Point::new(x, y));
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
    stage.set_position(shade, art.origin.x, art.origin.y);
    stage.set_depth(shade, SHADOW);
    let pitch = VenueArt::pitch_corners(layout);
    stage.draw(shade, |pen| {
        pen.fill_style(SHADE, SHADE_ALPHA);
        shade_outside(pen, (art.picture, pitch));
        for area in layout.off_pitch {
            let (left, right) = (
                f64::from(area.columns.min),
                f64::from(area.columns.max) + 1.0,
            );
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

    fn put(&self, holder: Node, (key, page): (&str, Page)) -> Node {
        let stage = self.show.stage();
        let texture = stage.add_texture(key, TextureInfo::image(page));
        let image = stage.image(holder, texture);
        stage.set_origin(image, 0.0, 0.0);
        image
    }

    async fn paint_base(self: Rc<Self>, holder: Node) {
        if let Ok(base) = self.fetch(BASE).await {
            self.put(holder, (&key_of(BASE), base));
            let layout = self.show.live().format.layout;
            shade_off_pitch(self.show.stage(), holder, (&self.art, layout));
        }
    }

    async fn paint_seats(self: Rc<Self>, holder: Node, (name, team): (&'static str, TeamId)) {
        if let Ok(page) = self.fetch(name).await {
            let seats = self.put(holder, (&key_of(name), page));
            let stage = self.show.stage();
            stage.set_depth(seats, SEATS);
            stage.set_tint(seats, self.show.kit_of(team).primary);
        }
    }

    fn layers(self: &Rc<Self>) -> Layers {
        let stage = self.show.stage();
        let holder = stage.container(self.holder);
        let base = stage.spawn(Rc::clone(self).paint_base(holder));
        let seats = self.seats.iter().copied();
        let seats = seats.map(|part| stage.spawn(Rc::clone(self).paint_seats(holder, part)));
        let work = iter::once(base).chain(seats).collect();
        Layers { holder, work }
    }

    async fn flatten(&self, layers: Layers) {
        for work in layers.work {
            work.await;
        }
        let stage = self.show.stage();
        if stage.texture(&key_of(BASE)).is_none() {
            return;
        }
        let picture = self.art.picture;
        let area = Rect::new(Point::default(), Size::new(picture.width, picture.height));
        let (page, drawn) = stage.flatten(layers.holder, area);
        drawn.await;
        let flat = self.put(self.holder, (&key_of("flat"), page));
        for old in self
            .flat
            .replace(Some(flat))
            .into_iter()
            .chain([layers.holder])
        {
            stage.destroy(old);
        }
        let parts = self.seats.iter().map(|(name, _)| *name);
        for name in parts.chain([BASE]) {
            if let Some(texture) = stage.texture(&key_of(name)) {
                stage.remove_texture(texture);
            }
        }
    }

    async fn keep_flat(self: Rc<Self>, (first, mut restored): (Layers, Moment)) -> ! {
        self.flatten(first).await;
        loop {
            restored.await;
            restored = self.show.files().restored();
            self.flatten(self.layers()).await;
        }
    }

    async fn paint_distance(show: Show, art: Rc<VenueArt>) {
        let path = format!("{}/distance.webp", art.folder);
        let Ok(page) = show.files().picture(&path, Filter::Linear).await else {
            return;
        };
        let stage = show.stage();
        let texture = stage.add_texture("venue:distance", TextureInfo::image(page));
        let picture = art.picture;
        let holder = stage.container(stage.world());
        stage.set_position(holder, picture.x, picture.y);
        stage.set_depth(holder, DISTANCE_DEPTH);
        let image = stage.image(holder, texture);
        stage.set_position(image, picture.width / 2.0, picture.height / 2.0);
        stage.set_scale(image, DISTANCE_SCALE);
    }
}

pub(super) fn show_backdrop(show: &Show, art: &Rc<VenueArt>) -> Task {
    let stage = show.stage();
    let holder = stage.container(stage.world());
    stage.set_position(holder, art.picture.x, art.picture.y);
    stage.set_depth(holder, PICTURE_DEPTH);
    let game = show.live();
    let names: &[&str] = if game.teams.len() > PAIR.len() {
        &ARENA
    } else {
        &PAIR
    };
    let backdrop = Rc::new(Backdrop {
        show: show.clone(),
        art: Rc::clone(art),
        holder,
        seats: names.iter().copied().zip(game.team_ids()).collect(),
        flat: Cell::new(None),
    });
    if matches!(game.format.venue, Venue::Stadium | Venue::Deathbowl) {
        stage.spawn(Backdrop::paint_distance(show.clone(), Rc::clone(art)));
    }
    let restored = show.files().restored();
    let layers = backdrop.layers();
    let base = layers.work.first().cloned();
    let flat = stage.spawn(backdrop.keep_flat((layers, restored)));
    base.unwrap_or(flat)
}
