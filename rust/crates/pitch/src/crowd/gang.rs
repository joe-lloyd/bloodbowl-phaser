use alloc::{format, rc::Rc};
use domain::events::{CrowdAttacks, Event, PitchCue, PlayerPushedIntoCrowd};

use super::{
    side::{LOOSE_BALL, Side, Spot},
    thugs::{BRAWL_MS, ELF, GANG, GOBLIN, ORC, Thug},
};
use crate::{
    ball::Ball,
    camera::CameraController,
    ground::CrewRoom,
    players::{PLAYER_DEPTH, PlayerSprite, Players},
    show::{Missing, Show, on},
    stage::{Ease, Node, Prop, Size, Stage, Star, Stroke, TextureId, Tween},
    tasks::Stopped,
};

const SHOVED: Spot = Spot::new(0.9, 0.0);
const PUNCHED: Spot = Spot::new(0.25, -0.35);
const KICKED: Spot = Spot::new(0.2, -0.55);

pub(super) fn draw(stage: &Stage, texture: TextureId, scale: f64) -> (Node, Node) {
    let actor = stage.container(stage.world());
    let shadow = stage.ellipse(actor, Size::new(40.0, 16.0));
    stage.set_position(shadow, 0.0, 1.0);
    stage.set_fill_style(shadow, 0, 0.25);
    let sprite = stage.sprite(actor, texture, "run/n/0");
    stage.set_origin(sprite, 0.5, 0.625);
    stage.set_scale(sprite, scale);
    stage.set_alpha(actor, 0.0);
    (actor, sprite)
}

fn animate(show: &Show, side: Side, thug: &'static Thug) {
    let stage = show.stage();
    let Some(texture) = stage.texture(&thug.key()) else {
        return;
    };
    let (actor, figure) = draw(stage, texture, thug.scale);
    let playing = show.clone();
    let run = Tween::count(0.0, BRAWL_MS).duration(BRAWL_MS);
    let run = run.on_update(move |elapsed| {
        let Some(pose) = thug.pose(side, elapsed) else {
            return;
        };
        let stage = playing.stage();
        stage.set_frame(figure, &pose.frame);
        stage.set_position(actor, pose.at.x, pose.at.y);
        stage.set_alpha(actor, pose.alpha);
        stage.set_depth(actor, PLAYER_DEPTH + pose.at.y);
    });
    let done = show.clone();
    stage.tween(run.on_complete(move || done.stage().destroy(actor)));
}

fn starburst(stage: &Stage, victim: &PlayerSprite, (size, height): (f64, f64)) {
    let star = stage.star(
        stage.world(),
        Star {
            points: 8,
            inner: 9.0,
            outer: 24.0,
        },
    );
    let at = victim.position();
    stage.set_position(star, at.x, at.y + victim.head_offset() * height);
    stage.set_fill_style(star, 0x00ff_f1a8, 1.0);
    stage.set_stroke_style(star, Stroke::new(3.0, 0x00d0_021b, 1.0));
    stage.set_depth(star, PLAYER_DEPTH + at.y + 60.0);
    stage.set_scale(star, 0.4 * size);
    let burst = Tween::of(star)
        .to(Prop::Scale, 1.5 * size)
        .to(Prop::Angle, 40.0)
        .to(Prop::Alpha, 0.0);
    stage.tween(burst.duration(320.0).ease(Ease::QuadOut).then_destroy());
}

pub(crate) struct CrowdGang {
    players: Rc<Players>,
    ball: Rc<Ball>,
    camera: Rc<CameraController>,
}

impl CrowdGang {
    pub(crate) fn install(players: &Rc<Players>, ball: &Rc<Ball>, camera: &Rc<CameraController>) {
        let show = &players.show;
        if !show.device().has_reduced_motion {
            for thug in GANG {
                let path = format!("/sprites/crowd-gang/{}", thug.name);
                let load = CrewRoom::load(show.clone(), thug.key(), path);
                show.stage()
                    .spawn(async move { load.await.map_err(|Missing| Stopped) });
            }
        }
        let gang = Rc::new(Self {
            players: Rc::clone(players),
            ball: Rc::clone(ball),
            camera: Rc::clone(camera),
        });
        on!(show, Handlers, Event::CrowdAttacks(call) => gang.start(call));
    }

    fn start(self: &Rc<Self>, call: &CrowdAttacks) {
        let show = self.players.show.clone();
        let victim = self.players.sprite(call.player);
        let push = self.players.in_crowd.borrow().get(&call.player).cloned();
        let id = call.presentation_id.clone();
        let this = Rc::clone(self);
        self.players.show.stage().spawn(async move {
            let result = match victim.zip(push) {
                Some((sprite, push)) => this.attack(sprite, push).await,
                None => Ok(()),
            };
            show.acknowledge(&id);
            result
        });
    }

    async fn attack(
        &self,
        victim: Rc<PlayerSprite>,
        push: PlayerPushedIntoCrowd,
    ) -> Result<(), Stopped> {
        let show = &self.players.show;
        show.playback().dice().landed().await;
        victim.motion().await;
        let side = Side::of(show.seen().format.layout, push.exit_square, push.into);
        if show.device().has_reduced_motion || !victim.can_stagger() {
            self.ball.fall_into_crowd(side.at(LOOSE_BALL));
            return Ok(());
        }
        self.camera.keep_in_view(&side.edges(push.exit_square));
        for thug in GANG {
            animate(show, side, thug);
        }
        self.beats(victim, side).await
    }

    async fn beats(&self, victim: Rc<PlayerSprite>, side: Side) -> Result<(), Stopped> {
        let show = &self.players.show;
        let stage = show.stage();
        let turn = stage.wait(ORC.hits - 80.0);
        let punch = stage.wait(ORC.hits);
        let kick = stage.wait(GOBLIN.hits);
        stage.wait(ELF.hits).await;
        show.tell(&Event::PitchCue(PitchCue::Contact));
        Rc::clone(&victim)
            .stagger_into_crowd(side.at(SHOVED))
            .await?;
        turn.await;
        victim.set_facing(side.facing(Spot::new(1.0, 0.0)));
        punch.await;
        show.tell(&Event::PitchCue(PitchCue::Contact));
        starburst(stage, &victim, (1.0, 0.8));
        self.ball.fall_into_crowd(side.at(LOOSE_BALL));
        self.camera.shake(140.0, 0.005);
        Rc::clone(&victim).animate_stagger(side.at(PUNCHED)).await?;
        kick.await;
        self.kick(&victim, side).await
    }

    async fn kick(&self, victim: &PlayerSprite, side: Side) -> Result<(), Stopped> {
        let show = &self.players.show;
        show.tell(&Event::PitchCue(PitchCue::Contact));
        starburst(show.stage(), victim, (0.7, 0.2));
        self.camera.shake(90.0, 0.003);
        let to = side.at(KICKED);
        let glide = Tween::of(victim.node()).to(Prop::X, to.x).to(Prop::Y, to.y);
        show.stage()
            .tween(glide.duration(170.0).ease(Ease::QuadOut))
            .await
    }
}
