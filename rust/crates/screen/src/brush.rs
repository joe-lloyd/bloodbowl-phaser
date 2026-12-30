use js_sys::Float32Array;
use pitch::stage::{DrawCall, FLOATS_PER_VERTEX, Frame};
use wasm_bindgen::JsValue;
use web_sys::{
    WebGl2RenderingContext as Gl, WebGlBuffer, WebGlProgram, WebGlUniformLocation,
    WebGlVertexArrayObject,
};

const VERTEX: &str = "#version 300 es
in vec2 at;
in vec2 texel;
in vec4 tint;
in float effect;
uniform vec4 view;
out vec2 spot;
out vec4 paint;
flat out float mode;
void main() {
  gl_Position = vec4(at * view.xy + view.zw, 0.0, 1.0);
  spot = texel;
  paint = tint;
  mode = effect;
}";
const FRAGMENT: &str = "#version 300 es
precision highp float;
uniform sampler2D picture;
in vec2 spot;
in vec4 paint;
flat in float mode;
out vec4 color;
void main() {
  vec4 found = texture(picture, spot);
  color = found * paint;
  if (mode == 1.0) color.rgb = mix(found.rgb, paint.rgb, found.a);
  if (mode == 2.0) color = paint;
}";
const FLOAT_BYTES: i32 = 4;
const PARTS: [(&str, i32); 4] = [("at", 2), ("texel", 2), ("tint", 4), ("effect", 1)];

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Surface {
    Canvas,
    Texture,
}

#[derive(Clone, Copy)]
pub(crate) struct Target {
    pub(crate) surface: Surface,
    pub(crate) width: i32,
    pub(crate) height: i32,
}

pub(crate) struct Brush {
    program: WebGlProgram,
    view: Option<WebGlUniformLocation>,
    shape: WebGlVertexArrayObject,
    buffer: WebGlBuffer,
    vertices: Float32Array,
}

fn missing(what: &str) -> JsValue {
    JsValue::from_str(&format!("The browser gave no {what}"))
}

fn attach(gl: &Gl, program: &WebGlProgram, (kind, source): (u32, &str)) -> Result<(), JsValue> {
    let shader = gl.create_shader(kind).ok_or_else(|| missing("shader"))?;
    gl.shader_source(&shader, source);
    gl.compile_shader(&shader);
    let is_ready = gl.get_shader_parameter(&shader, Gl::COMPILE_STATUS);
    if is_ready.as_bool() != Some(true) && !gl.is_context_lost() {
        let log = gl.get_shader_info_log(&shader).unwrap_or_default();
        return Err(JsValue::from_str(&log));
    }
    gl.attach_shader(program, &shader);
    gl.delete_shader(Some(&shader));
    Ok(())
}

fn linked(gl: &Gl) -> Result<WebGlProgram, JsValue> {
    let program = gl.create_program().ok_or_else(|| missing("program"))?;
    attach(gl, &program, (Gl::VERTEX_SHADER, VERTEX))?;
    attach(gl, &program, (Gl::FRAGMENT_SHADER, FRAGMENT))?;
    gl.link_program(&program);
    let is_ready = gl.get_program_parameter(&program, Gl::LINK_STATUS);
    if is_ready.as_bool() != Some(true) && !gl.is_context_lost() {
        let log = gl.get_program_info_log(&program).unwrap_or_default();
        return Err(JsValue::from_str(&log));
    }
    Ok(program)
}

fn describe(gl: &Gl, program: &WebGlProgram) {
    let floats: i32 = PARTS.iter().map(|(_, size)| size).sum();
    let mut offset = 0;
    for (name, size) in PARTS {
        if let Ok(index) = u32::try_from(gl.get_attrib_location(program, name)) {
            gl.enable_vertex_attrib_array(index);
            let stride = floats * FLOAT_BYTES;
            gl.vertex_attrib_pointer_with_i32(index, size, Gl::FLOAT, false, stride, offset);
        }
        offset += size * FLOAT_BYTES;
    }
}

impl Brush {
    pub(crate) fn new(gl: &Gl) -> Result<Self, JsValue> {
        let program = linked(gl)?;
        let shape = gl
            .create_vertex_array()
            .ok_or_else(|| missing("vertex array"))?;
        let buffer = gl.create_buffer().ok_or_else(|| missing("buffer"))?;
        gl.bind_vertex_array(Some(&shape));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&buffer));
        describe(gl, &program);
        gl.disable(Gl::DEPTH_TEST);
        gl.disable(Gl::CULL_FACE);
        gl.enable(Gl::BLEND);
        gl.enable(Gl::SCISSOR_TEST);
        gl.blend_func(Gl::ONE, Gl::ONE_MINUS_SRC_ALPHA);
        Ok(Self {
            view: gl.get_uniform_location(&program, "view"),
            program,
            shape,
            buffer,
            vertices: Float32Array::new_with_length(0),
        })
    }

    pub(crate) fn begin(&mut self, gl: &Gl, frame: &Frame, target: Target) {
        let Target {
            surface,
            width,
            height,
        } = target;
        let [red, green, blue, alpha] = frame.background;
        gl.viewport(0, 0, width, height);
        gl.scissor(0, 0, width, height);
        gl.clear_color(red, green, blue, alpha);
        gl.clear(Gl::COLOR_BUFFER_BIT);
        gl.use_program(Some(&self.program));
        let (across, down) = (2.0 / short(width), 2.0 / short(height));
        let (down, top) = match surface {
            Surface::Canvas => (-down, 1.0),
            Surface::Texture => (down, -1.0),
        };
        gl.uniform4f(self.view.as_ref(), across, down, -1.0, top);
        gl.bind_vertex_array(Some(&self.shape));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&self.buffer));
        let length = u32::try_from(frame.vertices.len()).unwrap_or(0);
        if self.vertices.length() < length {
            self.vertices = Float32Array::new_with_length(length.next_power_of_two());
        }
        let used = self.vertices.subarray(0, length);
        used.copy_from(&frame.vertices);
        gl.buffer_data_with_array_buffer_view(Gl::ARRAY_BUFFER, &used, Gl::STREAM_DRAW);
    }

    pub(crate) fn draw(gl: &Gl, call: &DrawCall, target: Target) {
        let edge = |value: f64| pitch::maths::whole(value.round());
        let clip = call.clip;
        let (left, top) = (edge(clip.x), edge(clip.y));
        let (right, bottom) = (edge(clip.right()), edge(clip.bottom()));
        let low = match target.surface {
            Surface::Canvas => target.height - bottom,
            Surface::Texture => top,
        };
        gl.scissor(left, low, right - left, bottom - top);
        let count = |vertices: usize| i32::try_from(vertices).unwrap_or(0);
        gl.draw_arrays(Gl::TRIANGLES, count(call.first), count(call.count));
    }
}

fn short(value: i32) -> f32 {
    u16::try_from(value).map_or(1.0, f32::from)
}

const _: () = assert!(
    FLOATS_PER_VERTEX == 9,
    "PARTS lists every float of a vertex"
);
