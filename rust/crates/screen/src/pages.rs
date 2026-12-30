use std::collections::{BTreeMap, VecDeque};

use js_sys::Uint8Array;
use pitch::{
    stage::{Filter, Page, PageId, TextRequest},
    tasks::Moment,
};
use wasm_bindgen::JsValue;
use web_sys::{
    HtmlCanvasElement, ImageBitmap, WebGl2RenderingContext as Gl, WebGlFramebuffer, WebGlTexture,
};

use crate::text::draw_text;

const BYTES_PER_PIXEL: u32 = 4;
const BYTES_PER_FRAME: u32 = 4_000_000;

struct Sheet {
    texture: Option<WebGlTexture>,
    text: Option<Box<TextRequest>>,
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

fn written(gl: &Gl, request: &TextRequest) -> Result<WebGlTexture, JsValue> {
    let texture = new_texture(gl, request.page.filter)?;
    fill_canvas(gl, &draw_text(request)?)?;
    Ok(texture)
}

fn blank(gl: &Gl, page: Page) -> Result<WebGlTexture, JsValue> {
    let texture = new_texture(gl, page.filter)?;
    reserve(gl, (page.width, page.height), None)?;
    Ok(texture)
}

impl Pages {
    pub(crate) fn begin(&mut self, gl: &Gl) -> Result<(), JsValue> {
        let texture = new_texture(gl, Filter::Nearest)?;
        reserve(gl, (1, 1), Some(&[0, 0, 0, 0]))?;
        self.empty = Some(texture);
        for sheet in self.sheets.values_mut() {
            let text = sheet.text.as_ref();
            sheet.texture = text.map(|request| written(gl, request)).transpose()?;
        }
        for stream in &mut self.streams {
            stream.row = 0;
        }
        Ok(())
    }

    pub(crate) fn show(
        &mut self,
        gl: &Gl,
        page: Page,
        picture: &ImageBitmap,
    ) -> Result<(), JsValue> {
        let texture = new_texture(gl, page.filter)?;
        fill_bitmap(gl, picture)?;
        self.keep(gl, page.id, texture);
        Ok(())
    }

    pub(crate) fn write(&mut self, gl: &Gl, request: TextRequest) -> Result<(), JsValue> {
        let texture = written(gl, &request)?;
        let page = request.page.id;
        self.keep(gl, page, texture);
        if let Some(sheet) = self.sheets.get_mut(&page) {
            sheet.text = Some(Box::new(request));
        }
        Ok(())
    }

    pub(crate) fn open_target(
        &mut self,
        gl: &Gl,
        page: Page,
    ) -> Result<WebGlFramebuffer, JsValue> {
        let texture = blank(gl, page)?;
        let framebuffer = gl.create_framebuffer();
        gl.bind_framebuffer(Gl::FRAMEBUFFER, framebuffer.as_ref());
        gl.framebuffer_texture_2d(
            Gl::FRAMEBUFFER,
            Gl::COLOR_ATTACHMENT0,
            Gl::TEXTURE_2D,
            Some(&texture),
            0,
        );
        self.keep(gl, page.id, texture);
        framebuffer.ok_or_else(|| JsValue::from_str("The browser gave no framebuffer"))
    }

    fn keep(&mut self, gl: &Gl, id: PageId, texture: WebGlTexture) {
        let sheet = Sheet {
            texture: Some(texture),
            text: None,
        };
        if let Some(old) = self.sheets.insert(id, sheet) {
            gl.delete_texture(old.texture.as_ref());
        }
    }

    pub(crate) fn holds(&self, id: PageId) -> bool {
        self.sheets.contains_key(&id)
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
        let mut room = BYTES_PER_FRAME;
        while let Some(mut stream) = self.streams.pop_front() {
            let stride = (stream.page.width * BYTES_PER_PIXEL).max(1);
            let rows = (room / stride).min(stream.page.height - stream.row);
            if rows == 0 {
                self.streams.push_front(stream);
                return Ok(());
            }
            self.fill_some(gl, &stream, rows)?;
            room -= rows * stride;
            stream.row += rows;
            if stream.row < stream.page.height {
                self.streams.push_front(stream);
                return Ok(());
            }
            stream.arrived.fire();
        }
        Ok(())
    }

    fn fill_some(&mut self, gl: &Gl, stream: &Stream, rows: u32) -> Result<(), JsValue> {
        let page = stream.page;
        if stream.row == 0 {
            let texture = blank(gl, page)?;
            self.keep(gl, page.id, texture);
        }
        let sheet = self.sheets.get(&page.id);
        let Some(texture) = sheet.and_then(|sheet| sheet.texture.as_ref()) else {
            return Ok(());
        };
        gl.bind_texture(Gl::TEXTURE_2D, Some(texture));
        fill_rows(gl, stream, rows)
    }

    pub(crate) fn release(&mut self, gl: &Gl, id: PageId) {
        if let Some(sheet) = self.sheets.remove(&id) {
            gl.delete_texture(sheet.texture.as_ref());
        }
    }

    pub(crate) fn bind(&self, gl: &Gl, page: Option<PageId>) {
        let sheet = page.and_then(|page| self.sheets.get(&page));
        let texture = sheet.and_then(|sheet| sheet.texture.as_ref());
        gl.bind_texture(Gl::TEXTURE_2D, texture.or(self.empty.as_ref()));
    }
}
