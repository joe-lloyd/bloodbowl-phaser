use js_sys::Uint8Array;
use pitch::{
    maths::{hypot, whole},
    stage::{Filter, FrameInfo, Page, Point, Rect, Size, Stage, TextureInfo},
};

const CELL: (u32, u32) = (64, 96);
const MARGIN: u32 = 8;
const POSES: u32 = 4;
const CLIPS: [&str; 2] = ["idle", "run"];
const SKIN: [f64; 3] = [232.0, 180.0, 140.0];
const SHIRT: [f64; 3] = [255.0, 255.0, 255.0];
const BOOTS: [f64; 3] = [40.0, 36.0, 44.0];

struct Blob {
    middle: Point,
    size: Size,
    color: [f64; 3],
}

fn blob(x: f64, y: f64, size: (f64, f64)) -> Blob {
    Blob {
        middle: Point::new(x, y),
        size: Size::new(size.0, size.1),
        color: SHIRT,
    }
}

fn figure(clip: u32, pose: u32) -> [Blob; 5] {
    let swing: f64 = match pose {
        1 => 1.0,
        3 => -1.0,
        _ => 0.0,
    };
    let stride = swing * if clip == 0 { 1.0 } else { 9.0 };
    let bob = swing.abs() * 2.0;
    let boot = |x: f64| Blob {
        color: BOOTS,
        ..blob(x, 80.0, (6.0, 12.0))
    };
    [
        boot(25.0 + stride),
        boot(39.0 - stride),
        blob(32.0, 52.0 + bob, (15.0, 20.0)),
        Blob {
            color: SKIN,
            ..blob(32.0, 24.0 + bob, (12.0, 13.0))
        },
        blob(32.0, 17.0 + bob, (13.0, 8.0)),
    ]
}

fn cover(blob: &Blob, at: Point) -> f64 {
    let across = (at.x - blob.middle.x) / blob.size.width;
    let down = (at.y - blob.middle.y) / blob.size.height;
    let edge = (1.0 - hypot(across, down)) * blob.size.width.min(blob.size.height);
    (edge + 0.5).clamp(0.0, 1.0)
}

fn pixel(blobs: &[Blob], at: Point) -> [u8; 4] {
    let mut shown = [0.0; 4];
    for blob in blobs {
        let share = cover(blob, at);
        let [red, green, blue] = blob.color;
        let paint = [red, green, blue, 255.0];
        for (part, new) in shown.iter_mut().zip(paint) {
            *part = *part * (1.0 - share) + new * share;
        }
    }
    shown.map(|part| u8::try_from(whole(part)).unwrap_or(u8::MAX))
}

fn paint(width: u32, height: u32) -> Vec<u8> {
    let figures: Vec<[Blob; 5]> = (0..2)
        .flat_map(|clip| (0..POSES).map(move |pose| figure(clip, pose)))
        .collect();
    let mut pixels = Vec::new();
    for y in 0..height {
        for x in 0..width {
            let cell = y / CELL.1 * POSES + x / CELL.0;
            let blobs = usize::try_from(cell)
                .ok()
                .and_then(|cell| figures.get(cell));
            let at = Point::new(f64::from(x % CELL.0) + 0.5, f64::from(y % CELL.1) + 0.5);
            pixels.extend(pixel(blobs.map_or(&[], |blobs| blobs), at));
        }
    }
    pixels
}

fn trimmed_frame(clip: u32, pose: u32) -> FrameInfo {
    let corner = |cell: u32, length: u32| f64::from(cell * length + MARGIN);
    let cut = Rect::new(
        Point::new(corner(pose, CELL.0), corner(clip, CELL.1)),
        Size::new(f64::from(CELL.0 - 2 * MARGIN), f64::from(CELL.1 - MARGIN)),
    );
    let name = CLIPS.get(usize::try_from(clip).unwrap_or(0)).unwrap_or(&"");
    FrameInfo {
        size: Size::new(f64::from(CELL.0), f64::from(CELL.1)),
        offset: Point::new(f64::from(MARGIN), f64::from(MARGIN)),
        ..FrameInfo::whole(&format!("{name}/{pose}"), cut)
    }
}

pub(super) fn frame_name(clip: &str, time: f64) -> String {
    let pose = whole(time / 160.0) % i32::try_from(POSES).unwrap_or(1);
    format!("{clip}/{pose}")
}

pub(super) struct Art {
    pub(super) page: Page,
    pub(super) pixels: Uint8Array,
    pub(super) info: TextureInfo,
}

pub(super) fn players(stage: &Stage) -> Art {
    let size = (CELL.0 * POSES, CELL.1 * 2);
    let page = stage.new_page(size, Filter::Linear);
    let frames = (0..2).flat_map(|clip| (0..POSES).map(move |pose| trimmed_frame(clip, pose)));
    Art {
        page,
        pixels: Uint8Array::from(paint(size.0, size.1).as_slice()),
        info: TextureInfo {
            pages: vec![page],
            frames: frames.collect(),
        },
    }
}

pub(super) fn checkers(stage: &Stage) -> Art {
    let page = stage.new_page((8, 8), Filter::Nearest);
    let mut pixels = Vec::new();
    for y in 0..8_u8 {
        for x in 0..8_u8 {
            let shade = if (x / 2 + y / 2) % 2 == 0 { 255 } else { 120 };
            pixels.extend([shade, shade, shade, 255]);
        }
    }
    let mut info = TextureInfo::image(page);
    info.frames.push(FrameInfo {
        size: Size::new(8.0, 8.0),
        offset: Point::new(3.0, 1.0),
        ..FrameInfo::whole("cut", Rect::new(Point::new(2.0, 2.0), Size::new(4.0, 4.0)))
    });
    Art {
        page,
        pixels: Uint8Array::from(pixels.as_slice()),
        info,
    }
}
