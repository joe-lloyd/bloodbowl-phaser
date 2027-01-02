use alloc::{borrow::ToOwned as _, collections::BTreeMap, rc::Rc, string::String, vec::Vec};
use core::cell::RefCell;

use super::{
    facing::Facing,
    pose::{Clip, Pose},
};
use crate::stage::Point;

const FALLBACK_MODEL: &str = "human_lineman";
const FEMALE: &str = "f";

pub type Sockets = BTreeMap<(Clip, Facing), Vec<Point>>;
pub type Positions = BTreeMap<String, Vec<(String, String)>>;
type Load = fn(&str) -> Option<Figure>;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Landing {
    pub centre: Point,
    pub share: Vec<f64>,
    pub yaw: Vec<f64>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LookOption {
    pub name: String,
    pub values: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Build {
    pub name: String,
    pub layers: Vec<String>,
    pub landings: BTreeMap<Clip, Landing>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Figure {
    pub frame: f64,
    pub anchor: Point,
    pub density: f64,
    pub idle_fps: f64,
    pub counts: BTreeMap<Clip, u32>,
    pub options: Vec<LookOption>,
    pub builds: Vec<Build>,
    pub has_pass_grip: bool,
    pub grips: Sockets,
    pub female_grips: Option<Sockets>,
    pub stunts: Vec<(&'static str, Vec<String>)>,
}

impl Default for Figure {
    fn default() -> Self {
        let counts = [
            (Clip::Block, 16),
            (Clip::Cheer, 21),
            (Clip::Fall, 16),
            (Clip::Idle, 78),
            (Clip::Pass, 18),
            (Clip::Run, 20),
        ];
        Self {
            frame: 384.0,
            anchor: Point::new(192.0, 240.0),
            density: 2.0,
            idle_fps: 30.0,
            counts: BTreeMap::from(counts),
            options: Vec::new(),
            builds: Vec::new(),
            has_pass_grip: false,
            grips: Sockets::new(),
            female_grips: None,
            stunts: Vec::new(),
        }
    }
}

impl Figure {
    #[must_use]
    pub fn stunts_of(&self, body: &str) -> Vec<&'static str> {
        let stunts = self.stunts.iter();
        stunts
            .filter(|(_, bodies)| bodies.iter().any(|one| one == body))
            .map(|(stunt, _)| *stunt)
            .collect()
    }

    #[must_use]
    pub fn count(&self, clip: Clip) -> u32 {
        self.counts.get(&clip).copied().unwrap_or(0)
    }

    #[must_use]
    pub fn build(&self, name: &str) -> Option<&Build> {
        self.builds.iter().find(|build| build.name == name)
    }

    #[must_use]
    pub fn ball_grip(&self, pose: Pose, body: Option<&str>) -> Option<Point> {
        let female = self.female_grips.as_ref();
        let sockets = female
            .filter(|_| body == Some(FEMALE))
            .unwrap_or(&self.grips);
        let samples = sockets.get(&(pose.clip, pose.facing))?;
        samples.get(usize::try_from(pose.index).ok()?).copied()
    }

    #[must_use]
    pub fn match_frame_names(&self) -> Vec<String> {
        let poses = self.counts.iter().flat_map(|(&clip, &count)| {
            Facing::ALL.into_iter().flat_map(move |facing| {
                (0..count).map(move |index| Pose::new(clip, facing, index).name())
            })
        });
        poses.collect()
    }
}

pub struct Figures {
    positions: Positions,
    load: Load,
    known: RefCell<BTreeMap<String, Rc<Figure>>>,
}

impl Default for Figures {
    fn default() -> Self {
        Self::new(Positions::new(), |_| None)
    }
}

impl Figures {
    #[must_use]
    pub const fn new(positions: Positions, load: Load) -> Self {
        Self {
            positions,
            load,
            known: RefCell::new(BTreeMap::new()),
        }
    }

    #[must_use]
    pub fn model_for(&self, roster: &str, position: &str) -> &str {
        let models = self.positions.get(roster).map_or(&[][..], Vec::as_slice);
        models
            .iter()
            .find(|(known, _)| known == position)
            .or_else(|| models.first())
            .map_or(FALLBACK_MODEL, |(_, model)| model)
    }

    #[must_use]
    pub fn figure(&self, model: &str) -> Rc<Figure> {
        let known = self.known.borrow().get(model).cloned();
        known.unwrap_or_else(|| {
            let found = (self.load)(model).or_else(|| (self.load)(FALLBACK_MODEL));
            let figure = Rc::new(found.unwrap_or_default());
            let mut known = self.known.borrow_mut();
            known.insert(model.to_owned(), Rc::clone(&figure));
            figure
        })
    }
}
