use pitch::stage::{Paint, Shadow, TextRequest, TextStyle};
use wasm_bindgen::JsValue;
use web_sys::{CanvasRenderingContext2d, HtmlCanvasElement};

use crate::fonts::{css_font, new_canvas};

fn css(paint: Paint) -> String {
    let [_, red, green, blue] = paint.color.to_be_bytes();
    format!("rgba({red}, {green}, {blue}, {})", paint.alpha)
}

fn cast_shadow(context: &CanvasRenderingContext2d, shadow: Shadow) {
    context.set_shadow_offset_x(shadow.offset.x);
    context.set_shadow_offset_y(shadow.offset.y);
    context.set_shadow_color(&css(shadow.paint));
    context.set_shadow_blur(0.0);
}

fn prepare(context: &CanvasRenderingContext2d, style: &TextStyle) -> Result<(), JsValue> {
    context.set_font(&css_font(&style.font));
    context.set_text_baseline("alphabetic");
    context.set_fill_style_str(&css(style.paint));
    if let Some(stroke) = style.stroke {
        context.set_stroke_style_str(&css(stroke.paint));
        context.set_line_width(stroke.width);
        context.set_line_cap("round");
        context.set_line_join("round");
    }
    context.translate(style.padding.width, style.padding.height)
}

pub(crate) fn draw_text(request: &TextRequest) -> Result<HtmlCanvasElement, JsValue> {
    let TextRequest { page, style, lines } = request;
    let (canvas, context) = new_canvas()?;
    canvas.set_width(page.width);
    canvas.set_height(page.height);
    context.scale(style.resolution, style.resolution)?;
    if let Some(background) = style.background {
        context.set_fill_style_str(&css(background));
        context.fill_rect(0.0, 0.0, f64::from(page.width), f64::from(page.height));
    }
    prepare(&context, style)?;
    if let Some(shadow) = style.shadow {
        cast_shadow(&context, shadow);
    }
    for line in lines {
        if style.stroke.is_some() {
            context.stroke_text(&line.text, line.at.x, line.at.y)?;
        }
        context.fill_text(&line.text, line.at.x, line.at.y)?;
    }
    Ok(canvas)
}
