use std::collections::{BTreeMap, VecDeque};

use js_sys::Uint8Array;
use pitch::{
    stage::{Filter, Page, PageId, TextRequest},
    tasks::Moment,
};
use wasm_bindgen::JsValue;
use web_sys::{HtmlCanvasElement, ImageBitmap, WebGl2RenderingContext as Gl, WebGlTexture};

use crate::text::draw_text;

const BYTES_PER_PIXEL: u32 = 4;
const BYTES_PER_FRAME: u32 = 4_000_000;

pub enum Picture {
    Canvas(HtmlCanvasElement),
    Bitmap(ImageBitmap),
    Pixels(Uint8Array),
}

enum Source {
    Picture(Picture),
    Text(Box<TextRequest>),
}

struct Sheet {
    texture: WebGlTexture,
    source: Option<(Page, Source)>,
}

struct Stream {
    page: Page,
    pixels: Uint8Array,
    row: u32,
    arrived: Moment,
}

#[derive(Default)]
pub(crate) struct Pages {
    sheets: BTreeMap<PageId, Sheet>,
    streams: VecDeque<Stream>,
    empty: Option<WebGlTexture>,
}

const fn index(value: u32) -> i32 {
    value.cast_signed()
}

fn new_texture(gl: &Gl, filter: Filter) -> Result<WebGlTexture, JsValue> {
    let texture = gl
        .create_texture()
        .ok_or_else(|| JsValue::from_str("The browser gave no texture"))?;
    let filter = match filter {
        Filter::Nearest => Gl::NEAREST,
        Filter::Linear => Gl::LINEAR,
    };
    gl.active_texture(Gl::TEXTURE0);
    gl.bind_texture(Gl::TEXTURE_2D, Some(&texture));
    let settings = [
        (Gl::TEXTURE_MIN_FILTER, filter),
        (Gl::TEXTURE_MAG_FILTER, filter),
        (Gl::TEXTURE_WRAP_S, Gl::CLAMP_TO_EDGE),
        (Gl::TEXTURE_WRAP_T, Gl::CLAMP_TO_EDGE),
    ];
    for (name, value) in settings {
        gl.tex_parameteri(Gl::TEXTURE_2D, name, index(value));
    }
    gl.pixel_storei(Gl::UNPACK_FLIP_Y_WEBGL, 0);
    Ok(texture)
}

fn reserve(gl: &Gl, (width, height): (u32, u32), pixels: Option<&[u8]>) -> Result<(), JsValue> {
    gl.pixel_storei(Gl::UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.tex_image_2d_with_i32_and_i32_and_i32_and_format_and_type_and_opt_u8_array(
        Gl::TEXTURE_2D,
        0,
        index(Gl::RGBA),
        index(width),
        index(height),
        0,
        Gl::RGBA,
        Gl::UNSIGNED_BYTE,
        pixels,
    )
}

fn fill_canvas(gl: &Gl, canvas: &HtmlCanvasElement) -> Result<(), JsValue> {
    gl.pixel_storei(Gl::UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.tex_image_2d_with_u32_and_u32_and_html_canvas_element(
        Gl::TEXTURE_2D,
        0,
        index(Gl::RGBA),
        Gl::RGBA,
        Gl::UNSIGNED_BYTE,
        canvas,
    )
}

fn fill_bitmap(gl: &Gl, bitmap: &ImageBitmap) -> Result<(), JsValue> {
    gl.pixel_storei(Gl::UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.tex_image_2d_with_u32_and_u32_and_image_bitmap(
        Gl::TEXTURE_2D,
        0,
        index(Gl::RGBA),
        Gl::RGBA,
        Gl::UNSIGNED_BYTE,
        bitmap,
    )
}

fn fill_rows(gl: &Gl, stream: &Stream, rows: u32) -> Result<(), JsValue> {
    let Stream {
        page, pixels, row, ..
    } = stream;
    let stride = page.width * BYTES_PER_PIXEL;
    let part = pixels.subarray(row * stride, (row + rows) * stride);
    gl.pixel_storei(Gl::UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.tex_sub_image_2d_with_i32_and_i32_and_u32_and_type_and_opt_js_u8_array(
        Gl::TEXTURE_2D,
        0,
        0,
        index(*row),
        index(page.width),
        index(rows),
        Gl::RGBA,
        Gl::UNSIGNED_BYTE,
        Some(&part),
    )
}

fn fill(gl: &Gl, page: Page, source: &Source) -> Result<(), JsValue> {
    match source {
        Source::Picture(Picture::Canvas(canvas)) => fill_canvas(gl, canvas),
        Source::Picture(Picture::Bitmap(bitmap)) => fill_bitmap(gl, bitmap),
        Source::Picture(Picture::Pixels(pixels)) => {
            reserve(gl, (page.width, page.height), Some(&pixels.to_vec()))
        }
        Source::Text(request) => fill_canvas(gl, &draw_text(request)?),
    }
}

impl Pages {
    pub(crate) fn begin(&mut self, gl: &Gl) -> Result<(), JsValue> {
        let texture = new_texture(gl, Filter::Nearest)?;
        reserve(gl, (1, 1), Some(&[0, 0, 0, 0]))?;
        self.empty = Some(texture);
        for sheet in self.sheets.values_mut() {
            if let Some((page, source)) = &sheet.source {
                sheet.texture = new_texture(gl, page.filter)?;
                fill(gl, *page, source)?;
            }
        }
        self.sheets.retain(|_, sheet| sheet.source.is_some());
        self.streams.clear();
        Ok(())
    }

    pub(crate) fn show(&mut self, gl: &Gl, page: Page, picture: Picture) -> Result<(), JsValue> {
        self.put(gl, page, Source::Picture(picture))
    }

    pub(crate) fn write(&mut self, gl: &Gl, request: TextRequest) -> Result<(), JsValue> {
        self.put(gl, request.page, Source::Text(Box::new(request)))
    }

    fn put(&mut self, gl: &Gl, page: Page, source: Source) -> Result<(), JsValue> {
        let texture = new_texture(gl, page.filter)?;
        fill(gl, page, &source)?;
        let source = Some((page, source));
        self.keep(gl, page.id, Sheet { texture, source });
        Ok(())
    }

    fn keep(&mut self, gl: &Gl, id: PageId, sheet: Sheet) {
        if let Some(old) = self.sheets.insert(id, sheet) {
            gl.delete_texture(Some(&old.texture));
        }
    }

    pub(crate) fn stream(&mut self, page: Page, pixels: Uint8Array) -> Moment {
        let arrived = Moment::new();
        self.streams.push_back(Stream {
            page,
            pixels,
            row: 0,
            arrived: arrived.clone(),
        });
        arrived
    }

    pub(crate) fn pump(&mut self, gl: &Gl) -> Result<(), JsValue> {
        let Some(mut stream) = self.streams.pop_front() else {
            return Ok(());
        };
        let Page {
            id,
            width,
            height,
            filter,
        } = stream.page;
        if stream.row == 0 {
            let texture = new_texture(gl, filter)?;
            reserve(gl, (width, height), None)?;
            let source = None;
            self.keep(gl, id, Sheet { texture, source });
        } else if let Some(sheet) = self.sheets.get(&id) {
            gl.bind_texture(Gl::TEXTURE_2D, Some(&sheet.texture));
        } else {
            return Ok(());
        }
        let rows = (BYTES_PER_FRAME / (width.max(1) * BYTES_PER_PIXEL)).max(1);
        let rows = rows.min(height - stream.row);
        fill_rows(gl, &stream, rows)?;
        stream.row += rows;
        if stream.row < height {
            self.streams.push_front(stream);
        } else {
            stream.arrived.fire();
        }
        Ok(())
    }

    pub(crate) fn release(&mut self, gl: &Gl, id: PageId) {
        if let Some(sheet) = self.sheets.remove(&id) {
            gl.delete_texture(Some(&sheet.texture));
        }
    }

    pub(crate) fn bind(&self, gl: &Gl, page: Option<PageId>) -> bool {
        let sheet = page.and_then(|page| self.sheets.get(&page));
        let texture = sheet.map(|sheet| &sheet.texture);
        gl.bind_texture(Gl::TEXTURE_2D, texture.or(self.empty.as_ref()));
        texture.is_some() || page.is_none()
    }
}
