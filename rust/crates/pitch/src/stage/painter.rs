use super::{
    cameras::{Cameras, Eye},
    colour::Paint,
    frame::{DrawCall, FLOATS_PER_VERTEX, Frame},
    geometry::{Matrix, Place, Point, Rect, Size},
    mesh::Mesh,
    nodes::{Body, Look, Node, Nodes, Picture},
    text::Text,
    textures::{PageId, Textures},
};
use crate::maths::{floor, narrow};

const TEXTURE_TIMES_TINT: f32 = 0.0;
const TINT_IN_THE_FORM_OF_THE_TEXTURE: f32 = 1.0;
const TINT_ONLY: f32 = 2.0;
const WHITE: u32 = 0x00ff_ffff;
const BLACK: Paint = Paint::solid(0);

#[derive(Clone, Copy)]
pub(super) struct Scene<'a> {
    pub(super) nodes: &'a Nodes,
    pub(super) textures: &'a Textures,
    pub(super) cameras: &'a Cameras,
}

struct Above {
    matrix: Matrix,
    alpha: f64,
    scroll_factor: f64,
}

struct Quad {
    page: PageId,
    corner: Point,
    size: Size,
    texels: [f32; 4],
    tint: [f32; 4],
    effect: f32,
}

struct Reach {
    low: [f32; 2],
    high: [f32; 2],
}

struct Brush<'a> {
    scene: Scene<'a>,
    eye: &'a Eye,
    matrix: Matrix,
    frame: &'a mut Frame,
    reach: Reach,
}

const NO_REACH: Reach = Reach {
    low: [f32::INFINITY; 2],
    high: [f32::NEG_INFINITY; 2],
};

impl Reach {
    const fn add(&mut self, [x, y]: [f32; 2]) {
        let ([left, top], [right, bottom]) = (self.low, self.high);
        self.low = [left.min(x), top.min(y)];
        self.high = [right.max(x), bottom.max(y)];
    }

    fn touches(&self, view: Rect) -> bool {
        let ([left, top], [right, bottom]) = (self.low.map(f64::from), self.high.map(f64::from));
        right > view.x && left < view.right() && bottom > view.y && top < view.bottom()
    }
}

impl Brush<'_> {
    fn node(&mut self, node: Node, above: &Above) {
        let nodes = self.scene.nodes;
        let Some(body) = nodes.get(node).filter(|body| body.is_drawn()) else {
            return;
        };
        let inside = Above {
            matrix: above.matrix.times(&body.matrix()),
            alpha: above.alpha * body.alpha,
            scroll_factor: above.scroll_factor * body.scroll_factor,
        };
        let anchor = body.anchor();
        match &body.look {
            Look::Container => {}
            Look::Drawing(pen) => self.mesh(pen.mesh(), Point::default(), &inside),
            Look::Shape(shape) => self.mesh(&shape.mesh, anchor, &inside),
            Look::Picture(picture) => self.picture(body, picture, (above, &inside)),
            Look::Text(text) => self.text(body, text, (above, &inside)),
        }
        for child in &body.children {
            self.node(*child, &inside);
        }
    }

    fn on_screen(&self, at: &Above) -> Matrix {
        let Point { x, y } = self.eye.scroll;
        let scroll = Point::new(-x * at.scroll_factor, -y * at.scroll_factor);
        self.matrix.times(&Matrix::moved(scroll)).times(&at.matrix)
    }

    fn mesh(&mut self, mesh: &Mesh, anchor: Point, inside: &Above) {
        let start = self.frame.vertices.len();
        let corner = Matrix::moved(Point::new(-anchor.x, -anchor.y));
        let place = self.on_screen(inside).times(&corner).narrowed();
        let mut points = mesh.points().iter();
        for run in mesh.runs() {
            let tint = run.paint.premultiplied(inside.alpha);
            let part = points.by_ref().take(run.count);
            let is_seen = tint.iter().any(|part| *part > 0.0);
            for at in part.filter(|_| is_seen) {
                self.vertex(place(*at), [0.0, 0.0], (tint, TINT_ONLY));
            }
        }
        self.commit(start, None);
    }

    fn picture(&mut self, body: &Body, picture: &Picture, (above, inside): (&Above, &Above)) {
        let textures = self.scene.textures;
        let cut = picture
            .frame
            .and_then(|frame| textures.cut(picture.texture, frame));
        let Some(cut) = cut else {
            return;
        };
        let anchor = body.anchor();
        let mut corner = Point::new(cut.info.offset.x - anchor.x, cut.info.offset.y - anchor.y);
        let mut scale = body.scale;
        if picture.is_mirrored {
            corner.x += 2.0 * anchor.x - cut.info.size.width;
            scale.x = -scale.x;
        }
        let quad = Quad {
            page: cut.page,
            corner,
            size: Size::new(cut.info.cut.width, cut.info.cut.height),
            texels: cut.corners,
            tint: Paint::solid(picture.tint).premultiplied(inside.alpha),
            effect: if picture.has_tint_fill {
                TINT_IN_THE_FORM_OF_THE_TEXTURE
            } else {
                TEXTURE_TIMES_TINT
            },
        };
        self.quad(&quad, &self.placed(body, scale, (above, inside)));
    }

    fn text(&mut self, body: &Body, text: &Text, (above, inside): (&Above, &Above)) {
        let anchor = body.anchor();
        let quad = Quad {
            page: text.page.id,
            corner: Point::new(-anchor.x, -anchor.y),
            size: text.size,
            texels: [0.0, 0.0, 1.0, 1.0],
            tint: Paint::solid(WHITE).premultiplied(inside.alpha),
            effect: TEXTURE_TIMES_TINT,
        };
        self.quad(&quad, &self.placed(body, body.scale, (above, inside)));
    }

    fn placed(&self, body: &Body, scale: Point, (above, inside): (&Above, &Above)) -> Matrix {
        let at = match (self.eye.is_rounding, body.parent) {
            (false, _) => body.at,
            (true, Some(parent)) if parent == self.eye.root => self.eye.on_pixel(body.at),
            (true, _) => Point::new(floor(body.at.x), floor(body.at.y)),
        };
        let local = Matrix::placed(&Place {
            at,
            rotation: body.rotation,
            scale,
        });
        self.on_screen(&Above {
            matrix: above.matrix.times(&local),
            ..*inside
        })
    }

    fn quad(&mut self, quad: &Quad, matrix: &Matrix) {
        let start = self.frame.vertices.len();
        let area = Rect::new(quad.corner, quad.size);
        let corner = |x: f64, y: f64| matrix.apply(Point::new(x, y));
        let first = corner(area.x, area.y);
        let shift = self.shift_to_pixel(first);
        let [top_left, bottom_left, bottom_right, top_right] = [
            first,
            corner(area.x, area.bottom()),
            corner(area.right(), area.bottom()),
            corner(area.right(), area.y),
        ]
        .map(|at| [narrow(at.x + shift.x), narrow(at.y + shift.y)]);
        let [left, top, right, bottom] = quad.texels;
        let tint = (quad.tint, quad.effect);
        self.vertex(top_left, [left, top], tint);
        self.vertex(bottom_left, [left, bottom], tint);
        self.vertex(bottom_right, [right, bottom], tint);
        self.vertex(top_left, [left, top], tint);
        self.vertex(bottom_right, [right, bottom], tint);
        self.vertex(top_right, [right, top], tint);
        self.commit(start, Some(quad.page));
    }

    fn shift_to_pixel(&self, at: Point) -> Point {
        let is_whole_zoom = self.eye.zoom <= floor(self.eye.zoom);
        if self.eye.is_rounding && is_whole_zoom {
            Point::new(floor(at.x + 0.5) - at.x, floor(at.y + 0.5) - at.y)
        } else {
            Point::default()
        }
    }

    fn vertex(&mut self, at: [f32; 2], texel: [f32; 2], (tint, effect): ([f32; 4], f32)) {
        self.reach.add(at);
        let ([x, y], [across, down], [red, green, blue, alpha]) = (at, texel, tint);
        self.frame
            .vertices
            .extend([x, y, across, down, red, green, blue, alpha, effect]);
    }

    fn commit(&mut self, start: usize, page: Option<PageId>) {
        let is_seen = core::mem::replace(&mut self.reach, NO_REACH).touches(self.eye.view);
        if !is_seen {
            self.frame.vertices.truncate(start);
            return;
        }
        let first = start / FLOATS_PER_VERTEX;
        let count = self.frame.vertices.len() / FLOATS_PER_VERTEX - first;
        let clip = self.eye.view;
        let fits = |call: &&mut DrawCall| {
            call.clip == clip && (call.page == page || call.page.is_none() || page.is_none())
        };
        match self.frame.calls.last_mut().filter(fits) {
            Some(call) => {
                call.page = call.page.or(page);
                call.count += count;
            }
            None => self.frame.calls.push(DrawCall {
                page,
                clip,
                first,
                count,
            }),
        }
    }

    fn background(&mut self, paint: Paint) {
        let start = self.frame.vertices.len();
        let view = self.eye.view;
        let tint = paint.premultiplied(1.0);
        let corner = |x: f64, y: f64| [narrow(x), narrow(y)];
        let (top_left, bottom_right) =
            (corner(view.x, view.y), corner(view.right(), view.bottom()));
        let bottom_left = corner(view.x, view.bottom());
        let top_right = corner(view.right(), view.y);
        for at in [
            top_left,
            bottom_left,
            bottom_right,
            top_left,
            bottom_right,
            top_right,
        ] {
            self.vertex(at, [0.0, 0.0], (tint, TINT_ONLY));
        }
        self.commit(start, None);
    }
}

pub(super) fn paint(scene: Scene<'_>, frame: &mut Frame) {
    frame.clear();
    frame.background = BLACK.premultiplied(1.0);
    for (index, eye) in scene
        .cameras
        .eyes()
        .filter(|eye| eye.is_visible)
        .enumerate()
    {
        let mut brush = Brush {
            scene,
            eye,
            matrix: eye.shaken(),
            frame: &mut *frame,
            reach: NO_REACH,
        };
        match eye.background {
            Some(paint) if index == 0 => brush.frame.background = paint.premultiplied(1.0),
            Some(paint) => brush.background(paint),
            None => {}
        }
        let top = Above {
            matrix: Matrix::IDENTITY,
            alpha: 1.0,
            scroll_factor: 1.0,
        };
        brush.node(eye.root, &top);
    }
}
