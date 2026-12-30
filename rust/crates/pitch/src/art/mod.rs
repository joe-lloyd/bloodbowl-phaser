pub mod paint;
mod palettes;
mod scale;
mod sheets;
mod stand;

pub use sheets::Sheet;

use alloc::{format, rc::Rc, string::String};

use domain::{
    events::{Event, LoadProgress, PitchReady},
    json::Json,
    state::words::Venue,
};

use crate::{
    show::{Missing, Show},
    stage::{Filter, Point, TextureId, TextureInfo},
};

const FAIR: &str = "fair";
const FULL: Json = Json::Whole(1);

#[derive(Clone, Copy, Debug)]
pub struct Backdrop {
    pub texture: TextureId,
    pub origin: Point,
}

pub struct Art {
    show: Show,
}

fn number(json: &Json) -> f64 {
    let whole = json.whole().and_then(|value| i32::try_from(value).ok());
    whole.map_or(0.0, f64::from)
}

fn origin_of(meta: &Json) -> Option<Point> {
    let sizes = meta.get("sizes")?.get("lo")?;
    let [x, y] = sizes.get("origin")?.list()? else {
        return None;
    };
    Some(Point::new(number(x), number(y)))
}

impl Art {
    #[must_use]
    pub fn new(show: &Show) -> Rc<Self> {
        Rc::new(Self { show: show.clone() })
    }

    fn folder(&self) -> String {
        match self.show.live().format.venue {
            Venue::Stadium => format!("/stadium/grounds/{FAIR}"),
            venue @ (Venue::Street
            | Venue::Beach
            | Venue::GutterStreet
            | Venue::GutterSewer
            | Venue::Deathbowl) => format!("/venues/{venue}"),
        }
    }

    pub async fn backdrop(&self) -> Result<Backdrop, Missing> {
        let (folder, files) = (self.folder(), self.show.files());
        let meta = files.json(&format!("{folder}/meta.json"));
        let picture = files.picture(&format!("{folder}/base.webp"), Filter::Linear);
        let (meta, page) = (meta.await?, picture.await?);
        let texture = self
            .show
            .stage()
            .add_texture("backdrop", TextureInfo::image(page));
        let origin = origin_of(&meta).ok_or(Missing)?;
        Ok(Backdrop { texture, origin })
    }

    pub fn announce(&self) {
        let venue = self.show.live().format.venue;
        let pitch = if venue == Venue::Stadium {
            FAIR
        } else {
            venue.word()
        };
        self.show
            .tell(&Event::LoadProgress(LoadProgress { progress: FULL }));
        self.show.tell(&Event::PitchReady(PitchReady {
            pitch: pitch.into(),
            lighting: "day".into(),
        }));
    }
}
