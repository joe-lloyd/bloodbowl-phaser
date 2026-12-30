use alloc::{rc::Rc, vec::Vec};

use domain::{events::Event, ids::TeamId, square::Square};

use super::{grounds::Grounds, iso::{grid_point_to_pixel, grid_to_pixel, pixel_to_grid, square_corners}};
use crate::{
    art::{Art, Backdrop},
    show::{Show, on},
    stage::{Node, Paint, Pen, Point, Rect, Size, Stage, Visibility},
};

pub const STEP_MS: f64 = 160.0;

const GRASS: [u32; 2] = [0x002d_5016, 0x0034_5a1b];
const END_ZONE: u32 = 0x003f_6d6a;
const LINE: u32 = 0x00ff_ffff;
const BENCH_COLUMNS: usize = 8;
const BENCH_GAP: f64 = 1.6;
const ROOM: f64 = 3.4;

pub struct Pitch {
    stage: Stage,
    marks: Node,
    cols: i8,
    rows: i8,
}

async fn show_backdrop(stage: Stage, art: Rc<Art>) {
    if let Ok(Backdrop { texture, origin }) = art.backdrop().await {
        let picture = stage.image(stage.world(), texture);
        stage.set_origin(picture, 0.0, 0.0);
        stage.set_position(picture, -origin.x, -origin.y);
        stage.set_depth(picture, 0.0);
    }
}

fn draw_square(pen: &mut Pen, square: Square, paint: Paint) {
    pen.fill_style(paint.color, paint.alpha);
    pen.fill_points(&square_corners(square, 0.0));
    pen.line_style(1.0, LINE, 0.18);
    pen.stroke_points(&square_corners(square, 0.0));
}

impl Pitch {
    #[must_use]
    pub fn new(show: &Show, art: &Rc<Art>) -> Rc<Self> {
        let stage = show.stage().clone();
        let layout = show.live().format.layout;
        stage.spawn(show_backdrop(stage.clone(), Rc::clone(art)));
        let floor = stage.graphics(stage.world());
        stage.set_depth(floor, 5.0);
        let marks = stage.graphics(stage.world());
        stage.set_depth(marks, 6.0);
        let pitch = Rc::new(Self {
            stage,
            marks,
            cols: layout.cols,
            rows: layout.rows,
        });
        pitch.draw_floor(show, floor);
        pitch.listen_to_shelter(show, floor);
        pitch
    }

    fn draw_floor(&self, show: &Show, floor: Node) {
        let game = show.live();
        let squares = (0..self.cols).flat_map(|x| (0..self.rows).map(move |y| Square::new(x, y)));
        let is_standable = |square: &Square| game.format.layout.is_inside(*square);
        let squares: Vec<Square> = squares.filter(is_standable).collect();
        let [light, dark] = GRASS;
        self.stage.draw(floor, |pen| {
            for square in squares {
                let is_end = game
                    .format
                    .layout
                    .frames
                    .iter()
                    .any(|frame| frame.scores_at(square));
                let is_light = (square.column() + square.row()) % 2 == 0;
                let grass = if is_light { light } else { dark };
                let color = if is_end { END_ZONE } else { grass };
                draw_square(pen, square, Paint::new(color, 0.55));
            }
        });
    }

    fn listen_to_shelter(self: &Rc<Self>, show: &Show, floor: Node) {
        let this = Rc::clone(self);
        on!(show, Venue, Event::PitchWeather(weather) => {
            let alpha = if weather.shelter.is_some() { 0.85 } else { 1.0 };
            this.stage.set_alpha(floor, alpha);
        });
    }

    #[must_use]
    pub fn get_pixel_position(&self, square: Square) -> Point {
        grid_to_pixel(square)
    }

    #[must_use]
    pub fn world_to_grid(&self, at: Point) -> Square {
        pixel_to_grid(at)
    }

    #[must_use]
    pub fn bench_spot(&self, team: TeamId, place: usize) -> Point {
        let column = u32::try_from(place % BENCH_COLUMNS).map_or(0.0, f64::from);
        let row = u32::try_from(place / BENCH_COLUMNS).map_or(0.0, f64::from);
        let half = f64::from(self.cols) / 2.0;
        let start = if team.place() == 0 { 0.5 } else { half + 1.0 };
        grid_point_to_pixel(start + column, f64::from(self.rows) + BENCH_GAP + row)
    }

    #[must_use]
    pub fn grounds(&self) -> Grounds {
        let (cols, rows) = (f64::from(self.cols), f64::from(self.rows));
        let corner = |(x, y)| grid_point_to_pixel(x, y);
        let world = self.area();
        let bench = |team| [0, BENCH_COLUMNS - 1].map(|place| self.bench_spot(team, place));
        Grounds {
            world,
            corners: [(0.0, 0.0), (cols, 0.0), (0.0, rows), (cols, rows)].map(corner),
            dugouts: [TeamId::FIRST, TeamId::SECOND].map(|team| bench(team).to_vec()).to_vec(),
            sidelines: Vec::new(),
        }
    }

    #[must_use]
    fn area(&self) -> Rect {
        let (cols, rows) = (f64::from(self.cols), f64::from(self.rows) + ROOM);
        let left = grid_point_to_pixel(0.0, rows).x;
        let right = grid_point_to_pixel(cols, 0.0).x;
        let top = grid_point_to_pixel(0.0, 0.0).y;
        let bottom = grid_point_to_pixel(cols, rows).y;
        Rect::new(Point::new(left, top), Size::new(right - left, bottom - top))
    }

    pub fn highlight_squares(&self, squares: &[Square], paint: Paint) {
        self.stage.set_visible(self.marks, Visibility::Shown);
        self.stage.draw(self.marks, |pen| {
            pen.fill_style(paint.color, paint.alpha);
            for square in squares {
                pen.fill_points(&square_corners(*square, 0.06));
            }
        });
    }

    pub fn clear_highlights(&self) {
        self.stage.draw(self.marks, Pen::clear);
    }
}
