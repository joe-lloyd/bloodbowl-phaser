use js_sys::Promise;
use pitch::playback::Playback;
use wasm_bindgen::JsValue;

pub(super) fn promise(playback: &Playback, wait: impl Future<Output = ()> + 'static) -> Promise {
    let mut wait = Some(wait);
    Promise::new(&mut |resolve, _| {
        if let Some(wait) = wait.take() {
            playback.spawn(async move {
                wait.await;
                let told = resolve.call0(&JsValue::NULL);
                debug_assert!(told.is_ok(), "A promise takes its answer");
            });
        }
    })
}
