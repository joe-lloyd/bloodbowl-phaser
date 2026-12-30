use js_sys::Uint8Array;
use pitch::art::paint::{Atlas, Flaw, Job, Layer};
use wasm_bindgen::{JsError, prelude::wasm_bindgen};

const BYTES: usize = 4;

#[wasm_bindgen]
pub struct Painted {
    width: usize,
    heights: Vec<usize>,
    pages: Vec<Uint8Array>,
    names: String,
    rects: Vec<i32>,
}

#[wasm_bindgen]
impl Painted {
    #[must_use]
    #[wasm_bindgen(getter)]
    pub fn width(&self) -> usize {
        self.width
    }

    #[must_use]
    #[wasm_bindgen(getter)]
    pub fn heights(&self) -> Vec<usize> {
        self.heights.clone()
    }

    #[must_use]
    #[wasm_bindgen(getter)]
    pub fn pages(&self) -> Vec<Uint8Array> {
        self.pages.clone()
    }

    #[must_use]
    #[wasm_bindgen(getter)]
    pub fn names(&self) -> String {
        self.names.clone()
    }

    #[must_use]
    #[wasm_bindgen(getter)]
    pub fn rects(&self) -> Vec<i32> {
        self.rects.clone()
    }
}

fn told(flaw: Flaw) -> JsError {
    JsError::new(flaw.0)
}

fn length(count: usize) -> u32 {
    u32::try_from(count).unwrap_or(u32::MAX)
}

fn page_of(atlas: &mut Atlas, page: usize, height: usize) -> Uint8Array {
    let stride = atlas.width * BYTES;
    let pixels = Uint8Array::new_with_length(length(stride * height));
    atlas.paint(page, |row, strip| {
        let start = length(row * stride);
        let end = start + length(strip.len());
        pixels.subarray(start, end).copy_from(strip);
    });
    pixels
}

#[wasm_bindgen]
pub fn paint(look: &str, files: Vec<Uint8Array>) -> Result<Painted, JsError> {
    let job = Job::read(look).map_err(told)?;
    let depth = job.depth(files.len());
    let layers = files
        .into_iter()
        .map(|file| Layer::open(&file.to_vec(), depth))
        .collect::<Result<Vec<_>, Flaw>>()
        .map_err(told)?;
    let mut atlas = job.atlas(&layers).map_err(told)?;
    let heights = atlas.heights.clone();
    let pages = heights
        .iter()
        .enumerate()
        .map(|(page, height)| page_of(&mut atlas, page, *height));
    let pages = pages.collect();
    let names: Vec<&str> = atlas.pieces.iter().map(|piece| piece.name).collect();
    let rects = atlas.pieces.iter().flat_map(|piece| piece.numbers());
    Ok(Painted {
        width: atlas.width,
        heights,
        pages,
        names: names.join("\n"),
        rects: rects.collect(),
    })
}
