use alloc::{borrow::ToOwned as _, rc::Rc, string::String, vec, vec::Vec};
use core::iter::repeat_n;

use domain::{
    events::Event,
    ids::TeamId,
    json::{Json, Record},
    state::team::Team,
    variants::Surface,
};

use super::{
    benches::Bench,
    crew::{CrewRoom, Role},
    staff::{Member, StaffSprite, Uniform},
};
use crate::{
    iso::grid_point_to_pixel,
    show::{Kit, Show},
    stage::{
        Contact, ContactKind, Font, HitArea, Node, Paint, Pen, Point, Stage, Stroke, TextStyle,
    },
};

const WIDTH: u8 = 6;
const DEPTH: f64 = 2.9;
const FLOOR_DEPTH: f64 = 5.0;
const LABEL_DEPTH: f64 = 6.0;
const DOOR_GAP: f64 = 0.2;
const DOOR_STEP: f64 = 0.5;
const LABEL_ANGLE: f64 = 26.565;

#[derive(Clone, Copy)]
struct Terrace {
    x: f64,
    y: f64,
    direction: f64,
}

struct Tiles {
    base: Paint,
    tiles: [Paint; 2],
}

const fn tiles_of(surface: Surface) -> Tiles {
    let (base, one, other) = match surface {
        Surface::Grass => (0x0062_462d, 0x0079_593b, 0x0070_5135),
        Surface::Cobbles => (0x002c_2722, 0x0054_4d45, 0x004a_443d),
        Surface::Sand => (0x006e_2f25, 0x009a_3f30, 0x00cb_b994),
        Surface::Sewer => (0x0022_281f, 0x0041_4a3e, 0x0039_4036),
    };
    let (floor, tile) = match surface {
        Surface::Grass => (1.0, 1.0),
        Surface::Cobbles | Surface::Sand | Surface::Sewer => (0.39, 0.18),
    };
    Tiles {
        base: Paint::new(base, floor),
        tiles: [Paint::new(one, tile), Paint::new(other, tile)],
    }
}

fn letters(size: f64, color: u32) -> TextStyle {
    TextStyle {
        font: Font {
            family: "Georgia, serif".to_owned(),
            size,
            ..Font::default()
        },
        paint: Paint::solid(color),
        ..TextStyle::default()
    }
}

impl Terrace {
    fn beside(bench: &Bench) -> Self {
        let xs = || bench.squares.iter().map(|(_, square)| square.x);
        let ys = || bench.squares.iter().map(|(_, square)| square.y);
        let is_home = ys().next().is_some_and(|y| y < 0.0);
        if is_home {
            Self {
                x: xs().fold(f64::NEG_INFINITY, f64::max) + 0.85,
                y: ys().fold(f64::NEG_INFINITY, f64::max) + 0.45,
                direction: -1.0,
            }
        } else {
            Self {
                x: xs().fold(f64::INFINITY, f64::min) - 6.85,
                y: ys().fold(f64::INFINITY, f64::min) - 0.45,
                direction: 1.0,
            }
        }
    }

    fn at(self, x: f64, y: f64) -> Point {
        grid_point_to_pixel(self.x + x, self.y + y * self.direction)
    }

    fn corners(self) -> [Point; 4] {
        let width = f64::from(WIDTH);
        [(0.0, 0.0), (width, 0.0), (width, DEPTH), (0.0, DEPTH)].map(|(x, y)| self.at(x, y))
    }

    fn entrance(self) -> Entrance {
        let beside = if self.direction < 0.0 {
            -DOOR_GAP
        } else {
            f64::from(WIDTH) + DOOR_GAP
        };
        let first = Member {
            role: Role::Coach,
            index: 0,
        };
        Entrance {
            tunnel: self.at(beside, DEPTH),
            door: self.at(beside, -DOOR_STEP),
            coach: self.slot(first),
        }
    }

    fn slot(self, member: Member) -> Point {
        let index = f64::from(member.index);
        let (x, y) = match member.role {
            Role::Cheerleader => (1.2 + index * 1.2, 0.55),
            Role::Fan => (1.5 + index * 1.5, 1.55),
            Role::Coach => (0.9 + index * 1.2, 2.45),
            Role::Apothecary | Role::Medic => (4.9, 2.45),
        };
        self.at(x, y)
    }

    fn draw(self, pen: &mut Pen, (tiles, border): (&Tiles, u32)) {
        let corners = self.corners();
        pen.fill_style(tiles.base.color, tiles.base.alpha);
        pen.fill_points(&corners);
        let [one, other] = tiles.tiles;
        for column in 0..WIDTH {
            for row in 0..3_u8 {
                let paint = if (column + row) % 2 == 0 { one } else { other };
                let (x, y) = (f64::from(column), f64::from(row));
                let tile = [(0.04, 0.04), (0.96, 0.04), (0.96, 0.9), (0.04, 0.9)];
                pen.fill_style(paint.color, paint.alpha);
                pen.fill_points(&tile.map(|(across, down)| self.at(x + across, y + down)));
            }
        }
        pen.line_style(2.0, border, 0.9);
        pen.stroke_points(&corners);
    }
}

fn label(stage: &Stage, (text, at): (&str, Point), style: &TextStyle) -> Node {
    let label = stage.text(stage.world(), text, style);
    stage.set_origin(label, 0.5, 0.5);
    stage.set_position(label, at.x, at.y);
    stage.set_depth(label, LABEL_DEPTH);
    label
}

fn members_of(team: &Team) -> Vec<Member> {
    let card = &team.card;
    let counts = [
        (Role::Coach, card.coaches.min(3)),
        (Role::Cheerleader, card.cheerleaders.min(4)),
        (Role::Apothecary, i32::from(card.apothecary)),
        (Role::Fan, card.dedicated_fans.min(3)),
    ];
    let members = counts.into_iter().flat_map(|(role, count)| {
        let count = usize::try_from(count).unwrap_or(0);
        repeat_n(role, count)
            .zip(0..)
            .map(|(role, index)| Member { role, index })
    });
    members.collect()
}

fn told(kind: Option<&str>, (name, effect): (&str, &str), count: i32) -> Json {
    let text = |text: &str| Json::Text(text.to_owned());
    let crew = [
        ("type", kind.map_or(Json::Null, text)),
        ("name", text(name)),
        ("effect", text(effect)),
        ("count", Json::Whole(count.into())),
    ];
    let record = |entries: Vec<(&str, Json)>| {
        let entries = entries.into_iter();
        let entries = entries.map(|(key, value)| (String::from(key), value));
        Json::Record(entries.collect::<Record>())
    };
    record(vec![
        ("kind", text("sidelineCrew")),
        ("crew", record(crew.into())),
    ])
}

fn info_of(role: Role, team: &Team) -> Json {
    let card = &team.card;
    match role {
        Role::Coach | Role::Medic => told(
            Some("coach"),
            (
                "Assistant Coach",
                "Adds to your team's Brilliant Coaching roll on the kickoff table.",
            ),
            card.coaches,
        ),
        Role::Cheerleader => told(
            Some("cheerleader"),
            (
                "Cheerleader",
                "Adds to your team's Cheering Fans roll on the kickoff table.",
            ),
            card.cheerleaders,
        ),
        Role::Apothecary => told(
            Some("apothecary"),
            (
                "Apothecary",
                "May patch up one Knocked Out or injured player, once per match.",
            ),
            i32::from(card.apothecary),
        ),
        Role::Fan => told(
            Some("fan"),
            (
                "Dedicated Fan",
                "Adds to your team's Pitch Invasion roll on the kickoff table, and to your matchday winnings.",
            ),
            card.dedicated_fans,
        ),
    }
}

fn no_crew() -> Json {
    told(
        None,
        (
            "No Sideline Crew",
            "This team retains no sideline staff, so it gets no bonus on the Brilliant Coaching, Cheering Fans, or Pitch Invasion kickoff rolls, and has no Apothecary to patch up an injured player.",
        ),
        0,
    )
}

fn draw_terrace(show: &Show, team: &Team, bench: &Bench) -> (Terrace, Kit) {
    let (stage, kit) = (show.stage(), show.kit_of(team.id));
    let terrace = Terrace::beside(bench);
    let floor = stage.graphics(stage.world());
    stage.set_depth(floor, FLOOR_DEPTH);
    let tiles = tiles_of(show.live().format.layout.surface);
    stage.draw(floor, |pen| terrace.draw(pen, (&tiles, kit.primary)));
    let title = TextStyle {
        stroke: Some(Stroke::new(3.0, 0x0035_2617, 1.0)),
        ..letters(14.0, 0x00ea_d9b7)
    };
    let middle = terrace.at(f64::from(WIDTH) / 2.0, 0.0);
    let sign = label(stage, ("SIDELINE CREW", middle), &title);
    stage.set_angle(sign, LABEL_ANGLE);
    (terrace, kit)
}

fn crew_of(
    show: &Show,
    room: &Rc<CrewRoom>,
    (team, bench, terrace, kit): (&Team, &Bench, Terrace, Kit),
) -> Vec<(Node, Json)> {
    let uniform = Uniform {
        roster: &team.card.roster,
        kit,
        facing: bench.facing,
    };
    let mut crew = Vec::new();
    for member in members_of(team) {
        let place = (member, terrace.slot(member));
        let figure = StaffSprite::new((show, room), place, &uniform);
        crew.push(inspect(show, figure.node(), info_of(member.role, team)));
    }
    if crew.is_empty() {
        let spot = ("NO STAFF", terrace.at(3.0, 1.5));
        let empty = label(show.stage(), spot, &letters(13.0, 0x00d6_c6a6));
        show.stage().set_hit_area(empty, HitArea::Whole);
        crew.push(inspect(show, empty, no_crew()));
    }
    crew
}

fn answer(show: &Show, contact: &Contact, info: &Json) {
    match contact.kind {
        ContactKind::Over | ContactKind::Down => show.tell(&Event::ShowInfo(info.clone())),
        ContactKind::Out if !contact.pointer.is_touch => show.tell(&Event::HidePlayerInfo),
        ContactKind::Out
        | ContactKind::Move
        | ContactKind::Up
        | ContactKind::Wheel(_)
        | ContactKind::Leave
        | ContactKind::DragStart
        | ContactKind::Drag(_)
        | ContactKind::DragEnd => {}
    }
}

fn inspect(show: &Show, node: Node, info: Json) -> (Node, Json) {
    let data = info.clone();
    let hands = show.clone();
    show.on_contact(move |contact| {
        if contact.node == Some(node) {
            answer(&hands, contact, &data);
        }
    });
    (node, info)
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Entrance {
    pub(crate) tunnel: Point,
    pub(crate) door: Point,
    pub(crate) coach: Point,
}

pub(super) struct Sideline {
    pub(super) team: TeamId,
    pub(super) entrance: Entrance,
    pub(super) corners: Vec<Point>,
    pub(super) crew: Vec<(Node, Json)>,
}

impl Sideline {
    pub(super) fn build(show: &Show, room: &Rc<CrewRoom>, (team, bench): (&Team, &Bench)) -> Self {
        let (terrace, kit) = draw_terrace(show, team, bench);
        let crew = crew_of(show, room, (team, bench, terrace, kit));
        Self {
            team: team.id,
            entrance: terrace.entrance(),
            corners: terrace.corners().to_vec(),
            crew,
        }
    }
}
