use alloc::{
    borrow::ToOwned as _, collections::BTreeMap, format, rc::Rc, string::String, vec::Vec,
};
use core::cell::RefCell;

use domain::json::Json;

use crate::{
    maths::whole,
    show::{Kit, Missing, Show},
    stage::{Filter, FrameInfo, Node, Page, Point, Rect, Size, Stage, TextureId, TextureInfo},
    tasks::Moment,
};

const SPRITES: &str = "/sprites/bloodbowl";
const DENSITY: f64 = 2.0;
const FPS: f64 = 15.0;

pub const LAYERS: [&str; 3] = ["base", "kit1", "kit2"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    Coach,
    Cheerleader,
    Apothecary,
    Fan,
    Medic,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CrewArt {
    pub model: &'static str,
    pub frame: f64,
    pub anchor: Point,
    pub idle: u32,
    pub cheer: u32,
}

const fn art(model: &'static str, (frame, x, y): (f64, f64, f64), beats: (u32, u32)) -> CrewArt {
    CrewArt {
        model,
        frame,
        anchor: Point::new(x, y),
        idle: beats.0,
        cheer: beats.1,
    }
}

const CREW: [CrewArt; 17] = [
    art("sideline_apothecary", (98.0, 49.0, 81.0), (63, 75)),
    art("sideline_cheerleader", (126.0, 63.0, 116.0), (54, 90)),
    art("sideline_coach", (94.0, 47.0, 78.0), (60, 72)),
    art("sideline_fan", (110.0, 55.0, 99.0), (63, 75)),
    art("sideline_fan_1", (100.0, 50.0, 92.0), (63, 75)),
    art("sideline_fan_2", (110.0, 55.0, 100.0), (63, 75)),
    art("sideline_fan_elves_0", (106.0, 53.0, 97.0), (63, 75)),
    art("sideline_fan_elves_1", (116.0, 58.0, 107.0), (63, 75)),
    art("sideline_fan_elves_2", (94.0, 47.0, 84.0), (63, 75)),
    art("sideline_fan_goblins_0", (74.0, 37.0, 66.0), (63, 75)),
    art("sideline_fan_goblins_1", (74.0, 37.0, 67.0), (63, 75)),
    art("sideline_fan_goblins_2", (74.0, 37.0, 67.0), (63, 75)),
    art("sideline_fan_orcs_0", (112.0, 56.0, 102.0), (63, 75)),
    art("sideline_fan_orcs_1", (106.0, 53.0, 94.0), (63, 75)),
    art("sideline_fan_orcs_2", (110.0, 55.0, 99.0), (63, 75)),
    art("sideline_medic", (178.0, 89.0, 116.0), (1, 0)),
    art("sideline_medic_1", (174.0, 87.0, 112.0), (1, 0)),
];

fn supporters(roster: &str) -> Option<&'static str> {
    match roster {
        "Dark Elf" | "Elven Union" | "High Elf" | "Witch Elf" | "Wood Elf" => Some("elves"),
        "Orc" | "Black Orc" => Some("orcs"),
        "Goblin" | "Night Goblin" | "Snotling" | "Underworld Denizens" => Some("goblins"),
        _ => None,
    }
}

#[must_use]
pub fn staff_model(role: Role, index: u32, roster: &str) -> String {
    let numbered = |name: &str| {
        if index > 0 {
            format!("{name}_{index}")
        } else {
            name.to_owned()
        }
    };
    match (role, supporters(roster)) {
        (Role::Fan, Some(race)) => format!("sideline_fan_{race}_{index}"),
        (Role::Fan, None) => numbered("sideline_fan"),
        (Role::Medic, _) => numbered("sideline_medic"),
        (Role::Coach, _) => "sideline_coach".to_owned(),
        (Role::Cheerleader, _) => "sideline_cheerleader".to_owned(),
        (Role::Apothecary, _) => "sideline_apothecary".to_owned(),
    }
}

impl CrewArt {
    pub(crate) fn dress(
        self,
        stage: &Stage,
        (parent, frame): (Node, &str),
        (textures, kit): ([Option<TextureId>; 3], Kit),
    ) -> Vec<Node> {
        let mut layers = Vec::new();
        let shadow = stage.ellipse(parent, Size::new(32.0, 13.0));
        stage.set_position(shadow, 0.0, 1.0);
        stage.set_fill_style(shadow, 0, 0.25);
        let tints = [None, Some(kit.primary), Some(kit.secondary)];
        for (texture, tint) in textures.into_iter().zip(tints) {
            let Some(texture) = texture else {
                continue;
            };
            let layer = stage.sprite(parent, texture, frame);
            stage.set_origin(
                layer,
                self.anchor.x / self.frame,
                self.anchor.y / self.frame,
            );
            stage.set_scale(layer, 1.0 / DENSITY);
            if let Some(tint) = tint {
                stage.set_tint(layer, tint);
            }
            layers.push(layer);
        }
        layers
    }

    #[must_use]
    pub fn of(model: &str) -> Option<Self> {
        CREW.into_iter().find(|art| art.model == model)
    }

    pub(super) fn pose_at(&self, role: Role, seconds: f64) -> (&'static str, u32) {
        let (idle, cheer) = (f64::from(self.idle) / FPS, f64::from(self.cheer) / FPS);
        let step = |seconds: f64, count: u32| {
            u32::try_from(whole(seconds * FPS)).unwrap_or(0) % count.max(1)
        };
        if role == Role::Cheerleader {
            return ("cheer", step(seconds, self.cheer));
        }
        let cycle = seconds % (idle + cheer);
        if cycle < idle {
            ("idle", step(cycle, self.idle))
        } else {
            ("cheer", step(cycle - idle, self.cheer))
        }
    }
}

fn number(json: Option<&Json>) -> f64 {
    let whole = json.and_then(Json::whole);
    whole
        .and_then(|whole| i32::try_from(whole).ok())
        .map_or(0.0, f64::from)
}

fn frame_of(name: &str, told: &Json) -> Option<FrameInfo> {
    let (cut, place, size) = (
        told.get("frame")?,
        told.get("spriteSourceSize")?,
        told.get("sourceSize")?,
    );
    let corner = |json: &Json| Point::new(number(json.get("x")), number(json.get("y")));
    let extent = |json: &Json| Size::new(number(json.get("w")), number(json.get("h")));
    Some(FrameInfo {
        name: name.to_owned(),
        page: 0,
        cut: Rect::new(corner(cut), extent(cut)),
        size: extent(size),
        offset: corner(place),
    })
}

fn texture_of(atlas: &Json, page: Page) -> TextureInfo {
    let frames = atlas.get("frames").and_then(Json::record);
    let frames = frames
        .into_iter()
        .flatten()
        .filter_map(|(name, told)| frame_of(name, told));
    TextureInfo {
        pages: Vec::from([page]),
        frames: frames.collect(),
    }
}

pub struct CrewRoom {
    show: Show,
    loads: RefCell<BTreeMap<String, Moment>>,
}

impl CrewRoom {
    #[must_use]
    pub fn new(show: &Show) -> Rc<Self> {
        Rc::new(Self {
            show: show.clone(),
            loads: RefCell::default(),
        })
    }

    pub(crate) async fn load(show: Show, key: String, path: String) -> Result<(), Missing> {
        let sheet = (format!("{path}.json"), format!("{path}.png"));
        Self::load_sheet(show, key, sheet).await
    }

    pub(crate) async fn load_sheet(
        show: Show,
        key: String,
        (atlas, picture): (String, String),
    ) -> Result<(), Missing> {
        let files = show.files();
        let atlas = files.json(&atlas);
        let picture = files.picture(&picture, Filter::Linear);
        let (atlas, page) = (atlas.await?, picture.await?);
        show.stage().add_texture(&key, texture_of(&atlas, page));
        Ok(())
    }

    fn loaded(&self, model: &str, layer: &str) -> (String, Moment) {
        let key = format!("player:{model}:{layer}");
        let known = self.loads.borrow().get(&key).cloned();
        let moment = known.unwrap_or_else(|| {
            let moment = Moment::new();
            self.loads.borrow_mut().insert(key.clone(), moment.clone());
            let path = format!("{SPRITES}/{model}/{layer}");
            let load = Self::load(self.show.clone(), key.clone(), path);
            let done = moment.clone();
            self.show.stage().spawn(async move {
                let found = load.await;
                debug_assert!(found.is_ok(), "The sideline art is there");
                done.fire();
            });
            moment
        });
        (key, moment)
    }

    pub async fn layers(self: Rc<Self>, model: String) -> [Option<TextureId>; 3] {
        let loads = LAYERS.map(|layer| self.loaded(&model, layer));
        for (_, moment) in &loads {
            moment.clone().await;
        }
        loads.map(|(key, _)| self.show.stage().texture(&key))
    }
}
