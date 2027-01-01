use domain::{
    ids::PlayerId, json::Json, managers::block_manager::preview_block, square::Square,
    wire::Wire as _,
};
use pitch::iso::{grid_to_pixel, pixel_to_grid};
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

use super::{Host, failed};

#[wasm_bindgen]
impl Host {
    #[wasm_bindgen(js_name = previewBlock)]
    pub fn preview_block(&self, attacker: String, defender: String) -> Result<(), JsValue> {
        let names = self.show.live().names();
        let player = |id| PlayerId::from_json(&Json::Text(id), &names).map_err(failed);
        let (from, to) = (player(attacker)?, player(defender)?);
        self.show.rehearse(|game| preview_block(game, from, to));
        Ok(())
    }

    #[wasm_bindgen(js_name = playerPose)]
    #[must_use]
    pub fn player_pose(&self, key: String) -> Vec<f64> {
        let Some(window) = self.window.get() else {
            return Vec::new();
        };
        let Ok(id) = PlayerId::from_json(&Json::Text(key), &self.show.seen().names()) else {
            return Vec::new();
        };
        let Some(sprite) = window.board.players.on_board(id) else {
            return Vec::new();
        };
        let here = sprite.position();
        let tile = pixel_to_grid(here);
        let visible = self.show.stage().is_visible(sprite.node());
        Vec::from([
            here.x,
            here.y,
            f64::from(tile.column()),
            f64::from(tile.row()),
            f64::from(u8::from(visible)),
            f64::from(u8::from(sprite.is_swinging())),
            f64::from(u8::from(sprite.is_benched())),
        ])
    }

    #[wasm_bindgen(js_name = ballPose)]
    #[must_use]
    pub fn ball_pose(&self) -> Vec<f64> {
        let pose = self
            .window
            .get()
            .and_then(|window| window.board.ball.pose());
        pose.map_or_else(Vec::new, |(at, altitude)| Vec::from([at.x, at.y, altitude]))
    }

    #[wasm_bindgen(js_name = padSquare)]
    #[must_use]
    pub fn pad_square(&self) -> Vec<i32> {
        let stage = self.show.stage();
        let nodes = stage.children(stage.world());
        let mark = nodes
            .into_iter()
            .find(|&node| stage.name(node) == "pad_marker" && stage.is_visible(node));
        mark.map_or_else(Vec::new, |node| {
            let at = pixel_to_grid(stage.position(node));
            Vec::from([at.column(), at.row()])
        })
    }

    #[wasm_bindgen(js_name = worldSquare)]
    #[must_use]
    pub fn world_square(x: i32, y: i32) -> Vec<f64> {
        let spot = grid_to_pixel(Square::of(x, y));
        Vec::from([spot.x, spot.y])
    }

    #[wasm_bindgen(js_name = pitchSpeed)]
    #[must_use]
    pub fn pitch_speed(&self) -> f64 {
        self.show.stage().speed()
    }

    #[wasm_bindgen(js_name = setStopDuration)]
    pub fn set_stop_duration(&self, ms: u32) {
        if let Some(window) = self.window.get() {
            window.board.freeze.set_stop_duration(f64::from(ms));
        }
    }

    #[wasm_bindgen(js_name = framePlay)]
    pub fn frame_play(&self, ends: &[i32]) {
        let squares: Vec<Square> = ends.as_chunks::<2>().0.iter().map(|&[x, y]| Square::of(x, y)).collect();
        if let Some(window) = self.window.get() {
            window
                .board
                .camera
                .fit_squares(&squares, if squares.len() > 2 { 450.0 } else { 1.0 });
            self.frames.wake();
        }
    }

    #[wasm_bindgen(js_name = cameraState)]
    #[must_use]
    pub fn camera_state(&self) -> Vec<f64> {
        let camera = self.show.stage().camera();
        let centre = camera.midpoint();
        Vec::from([
            camera.zoom(),
            centre.x,
            centre.y,
            f64::from(u8::from(camera.is_panning())),
            f64::from(u8::from(camera.is_zooming())),
        ])
    }

    #[wasm_bindgen(js_name = pitchLayers)]
    #[must_use]
    pub fn pitch_layers(&self) -> Vec<String> {
        self.window
            .get()
            .into_iter()
            .flat_map(|window| window.board.pitch.layer_names())
            .map(str::to_owned)
            .collect()
    }

    #[wasm_bindgen(js_name = dugoutToCanvas)]
    #[must_use]
    pub fn dugout_to_canvas(&self, seat: usize) -> Vec<f64> {
        let camera = self.show.stage().camera();
        self.window
            .get()
            .into_iter()
            .flat_map(|window| window.board.camera.dugout(seat))
            .flat_map(|world| {
                let point = camera.screen_point(*world);
                [point.x, point.y]
            })
            .collect()
    }

    #[wasm_bindgen(js_name = squareToCanvas)]
    #[must_use]
    pub fn square_to_canvas(&self, x: i32, y: i32) -> Vec<f64> {
        let world = grid_to_pixel(Square::of(x, y));
        let at = self.show.stage().camera().screen_point(world);
        Vec::from([at.x, at.y])
    }
}
