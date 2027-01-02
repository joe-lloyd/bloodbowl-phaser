use alloc::{
    boxed::Box,
    format,
    rc::Rc,
    string::{String, ToString as _},
    vec,
    vec::Vec,
};
use core::cell::{Cell, RefCell};

use domain::json::Json;

use super::{Easel, Sheet};
use crate::{
    art::paint::fixtures::{DISC, packed},
    show::{Arrival, Device, Files, Kit, Missing, PaintJob, Painted},
    stage::{Filter, Font, FontHeight, Fonts, Page, Size, Stage},
    tasks::Moment,
};

const FOLDER: &str = "/sprites/bloodbowl/troll/layered/m";

struct NoLetters;

impl Fonts for NoLetters {
    fn height(&self, _: &Font) -> FontHeight {
        FontHeight {
            ascent: 0.0,
            descent: 0.0,
        }
    }

    fn width(&self, _: &Font, _: &str) -> f64 {
        0.0
    }
}

struct Shelf {
    has_stand: bool,
    asked: RefCell<Vec<String>>,
    failures: Cell<u32>,
    workers: Option<RefCell<Vec<PaintJob>>>,
}

const DESKTOP: Device = Device {
    has_reduced_motion: false,
    is_phone: false,
    pixel_ratio: 2.0,
};
const PHONE: Device = Device {
    is_phone: true,
    ..DESKTOP
};

fn arrived() -> Moment {
    let moment = Moment::new();
    moment.fire();
    moment
}

impl Files for Shelf {
    fn json(&self, _: &str) -> Arrival<Json> {
        Box::pin(async { Err(Missing) })
    }

    fn bytes(&self, path: &str) -> Arrival<Rc<[u8]>> {
        self.asked.borrow_mut().push(path.replace(FOLDER, ""));
        let is_stand = path.ends_with("stand.layer");
        let is_failing = !is_stand && self.failures.get() > 0;
        if is_failing {
            self.failures.update(|left| left - 1);
        }
        let is_found =
            !is_failing && !path.ends_with("dodge.layer") && (self.has_stand || !is_stand);
        let found = is_found.then(|| packed(DISC).into()).ok_or(Missing);
        Box::pin(async { found })
    }

    fn picture(&self, _: &str, _: Filter) -> Arrival<Page> {
        Box::pin(async { Err(Missing) })
    }

    fn pixels(&self, page: Page, rgba: &[u8]) -> Moment {
        let bytes = page.width * page.height * 4;
        assert_eq!(rgba.len(), usize::try_from(bytes).unwrap());
        arrived()
    }

    fn paint(&self, job: &PaintJob) -> Option<Arrival<Painted>> {
        self.workers.as_ref()?.borrow_mut().push(job.clone());
        Some(Box::pin(async { Err(Missing) }))
    }
}

fn sheet() -> Sheet {
    Sheet {
        key: "look:troll".into(),
        model: "troll".into(),
        body: "m".into(),
        layers: vec!["base".into()],
        shades: vec![],
        kit: Kit {
            primary: 0x008b_0000,
            secondary: 0x0000_ff00,
        },
        frame: 32.0,
        density: 2.0,
        names: vec!["idle/s/0".into(), "idle/s/1".into(), "fall/s/0".into()],
        stunts: vec![],
    }
}

fn easel(shelf: Shelf) -> (Rc<Easel>, Rc<Shelf>) {
    let shelf = Rc::new(shelf);
    let stage = Stage::new(Rc::new(NoLetters), Size::new(400.0, 300.0));
    (Easel::new(&stage, Rc::<Shelf>::clone(&shelf)), shelf)
}

fn order(easel: &Rc<Easel>, device: Device) {
    let this = Rc::clone(easel);
    easel
        .stage
        .spawn(async move { this.sheets(vec![sheet(), sheet()], device).await });
}

fn shown(easel: &Easel, name: &str) -> String {
    let texture = easel.stage.texture("look:troll");
    let frame = texture.and_then(|texture| easel.stage.frame_info(texture, name));
    frame.map_or_else(
        || "nothing".into(),
        |frame| {
            format!(
                "{} at {},{}",
                frame.size.width, frame.offset.x, frame.offset.y
            )
        },
    )
}

#[test]
fn a_look_stands_at_once_and_gets_its_animations_later() {
    let shelf = Shelf {
        has_stand: true,
        asked: RefCell::default(),
        failures: Cell::new(1),
        workers: None,
    };
    let (easel, shelf) = easel(shelf);
    order(&easel, PHONE);
    easel.stage.step(1.0);
    assert_eq!(shown(&easel, "idle/s/1"), "20 at 0,0");
    let asked = shelf.asked.take().join(" ");
    assert_eq!(asked, "/stand.layer /base.layer /dodge.layer");
    (0..399).for_each(|_| easel.stage.step(10.0));
    assert_eq!(shelf.asked.take(), Vec::<String>::new());
    (0..3).for_each(|_| easel.stage.step(10.0));
    let asked = shelf.asked.take().join(" ");
    assert_eq!(asked, "/base.layer /dodge.layer");
    assert_eq!(shown(&easel, "idle/s/0"), "20 at 0,0");
}

#[test]
fn a_look_asks_for_its_stunts_only_when_it_has_them_and_may_move() {
    let still = Device {
        has_reduced_motion: true,
        ..PHONE
    };
    let kicker = Sheet {
        stunts: vec!["kick", "plant"],
        ..sheet()
    };
    assert_eq!(sheet().moves(PHONE), ["dodge"]);
    assert_eq!(kicker.moves(PHONE), ["dodge", "kick", "plant"]);
    assert_eq!(kicker.moves(still).len(), 0);
}

#[test]
fn a_failed_worker_gives_the_look_back_to_the_local_painter() {
    let shelf = Shelf {
        has_stand: false,
        asked: RefCell::default(),
        failures: Cell::new(0),
        workers: Some(RefCell::default()),
    };
    let (easel, shelf) = easel(shelf);
    order(&easel, DESKTOP);
    easel.stage.step(1.0);
    let jobs = shelf.workers.as_ref().unwrap().take();
    assert_eq!(
        jobs,
        [PaintJob {
            look: r#"{"size":32,"eighths":8,"primary":9109504,"secondary":65280}"#.to_string(),
            files: vec![format!("{FOLDER}/base.layer")],
            extras: vec![format!("{FOLDER}/dodge.layer")],
        }]
    );
    assert_eq!(shown(&easel, "idle/s/0"), "32 at 3,5");
}
