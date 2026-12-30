use alloc::rc::Rc;
use core::cell::Cell;

use domain::events::Event;

use crate::{
    ground::Pitch,
    show::{Motion, Show, on},
    stage::{Point, Rect, Size},
};

const BACKGROUND: u32 = 0x0014_1a17;
const MARGIN: Size = Size::new(1.06, 1.3);

pub struct Camera {
    show: Show,
    area: Rect,
    fitted: Cell<Size>,
}

impl Camera {
    pub fn install(show: &Show, pitch: &Rc<Pitch>) {
        let camera = Rc::new(Self {
            show: show.clone(),
            area: pitch.area(),
            fitted: Cell::default(),
        });
        camera.fit();
        let this = Rc::clone(&camera);
        show.each_frame(move |_| {
            this.fit();
            Motion::Still
        });
        let this = camera;
        on!(show, Camera, Event::CameraReset(_) => this.fitted.set(Size::default()));
    }

    fn fit(&self) {
        let stage = self.show.stage();
        let size = stage.size();
        if self.fitted.replace(size) == size {
            return;
        }
        let eye = stage.camera();
        let wanted = Size::new(
            self.area.width * MARGIN.width,
            self.area.height * MARGIN.height,
        );
        eye.set_background(BACKGROUND);
        eye.set_zoom((size.width / wanted.width).min(size.height / wanted.height));
        eye.centre_on(Point::new(
            self.area.x + self.area.width / 2.0,
            self.area.y + self.area.height / 2.0,
        ));
    }
}
