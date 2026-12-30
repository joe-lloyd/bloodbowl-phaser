use alloc::boxed::Box;

use domain::{
    ids::PlayerId,
    rules::{jump::RouteStep, pass_range::PassType},
    square::Square,
};

use crate::{
    ground::{Focus, JumpFan, Layer, Pitch, RouteRoll},
    playback::Drawing,
    players::Players,
};

pub trait InteractionPitch {
    fn clear_highlights(&self);

    fn clear_path(&self);

    fn clear_hover(&self);

    fn clear_pass_visualization(&self);

    fn clear_layer(&self, layer: Layer);

    fn mark_target(&self, square: Square, color: u32) {
        self.highlight_square(square, color);
    }

    fn remove_targets(&self) {}

    fn highlight_square(&self, square: Square, color: u32);

    fn highlight_crowd_square(&self, square: Square, color: u32);

    fn highlight_hover_square(&self, square: Square, focus: Focus);

    fn draw_movement_path(&self, path: &[RouteStep], rolls: &[RouteRoll], movement_left: i32);

    fn draw_jump_targets(&self, fan: &JumpFan);

    fn draw_range_overlay(&self, reachable: &[Square]);

    fn draw_sprint_risks(&self, risks: &[Square]);

    fn draw_tackle_zones(&self, zones: &[Square]);

    fn draw_pass_zones(&self, zones: &[(Square, PassType)]);

    fn draw_pass_line(&self, from: Square, to: Square, kind: Option<PassType>);

    fn draw_intercept_zone(&self, line: (Square, Square), zone: &[Square], threats: &[Square]);

    fn draw_interception_rolls(&self, rolls: &[(Square, i32)]);

    fn draw_handoff_targets(&self, targets: &[Square]);

    fn draw_assist_rings(&self, ours: &[Square], theirs: &[Square]);
}

pub trait InteractionScene {
    fn highlight_player(&self, player: PlayerId, color: u32);

    fn unhighlight_player(&self, player: PlayerId);

    fn player_settled(&self, player: PlayerId) -> Drawing;
}

impl InteractionPitch for Pitch {
    fn clear_highlights(&self) {
        Self::clear_highlights(self);
    }

    fn clear_path(&self) {
        Self::clear_path(self);
    }

    fn clear_hover(&self) {
        Self::clear_hover(self);
    }

    fn clear_pass_visualization(&self) {
        Self::clear_pass_visualization(self);
    }

    fn mark_target(&self, square: Square, color: u32) {
        self.highlight_target(square, color);
    }

    fn remove_targets(&self) {
        self.clear_layer(Layer::BiteTarget);
    }

    fn clear_layer(&self, layer: Layer) {
        Self::clear_layer(self, layer);
    }

    fn highlight_square(&self, square: Square, color: u32) {
        Self::highlight_square(self, square, color);
    }

    fn highlight_crowd_square(&self, square: Square, color: u32) {
        Self::highlight_crowd_square(self, square, color);
    }

    fn highlight_hover_square(&self, square: Square, focus: Focus) {
        Self::highlight_hover_square(self, square, focus);
    }

    fn draw_movement_path(&self, path: &[RouteStep], rolls: &[RouteRoll], movement_left: i32) {
        Self::draw_movement_path(self, path, rolls, movement_left);
    }

    fn draw_jump_targets(&self, fan: &JumpFan) {
        Self::draw_jump_targets(self, fan);
    }

    fn draw_range_overlay(&self, reachable: &[Square]) {
        Self::draw_range_overlay(self, reachable);
    }

    fn draw_sprint_risks(&self, risks: &[Square]) {
        Self::draw_sprint_risks(self, risks.iter().copied());
    }

    fn draw_tackle_zones(&self, zones: &[Square]) {
        Self::draw_tackle_zones(self, zones.iter().copied());
    }

    fn draw_pass_zones(&self, zones: &[(Square, PassType)]) {
        Self::draw_pass_zones(self, zones.iter().copied());
    }

    fn draw_pass_line(&self, from: Square, to: Square, kind: Option<PassType>) {
        Self::draw_pass_line(self, from, to, kind);
    }

    fn draw_intercept_zone(&self, line: (Square, Square), zone: &[Square], threats: &[Square]) {
        Self::draw_intercept_zone(self, line, zone, threats);
    }

    fn draw_interception_rolls(&self, rolls: &[(Square, i32)]) {
        Self::draw_interception_rolls(self, rolls);
    }

    fn draw_handoff_targets(&self, targets: &[Square]) {
        Self::draw_handoff_targets(self, targets);
    }

    fn draw_assist_rings(&self, ours: &[Square], theirs: &[Square]) {
        Self::draw_assist_rings(self, ours, theirs);
    }
}

impl InteractionScene for Players {
    fn highlight_player(&self, player: PlayerId, color: u32) {
        Self::highlight_player(self, player, color);
    }

    fn unhighlight_player(&self, player: PlayerId) {
        Self::unhighlight_player(self, player);
    }

    fn player_settled(&self, player: PlayerId) -> Drawing {
        let motion = self.sprite(player).map(|sprite| sprite.motion());
        Box::pin(async move {
            if let Some(motion) = motion {
                motion.await;
            }
        })
    }
}
