use js_sys::{Array, Int32Array, JsString, Promise, Uint8Array, WebAssembly, futures::spawn_local};
use wasm_bindgen::{JsCast as _, JsValue, closure::Closure, prelude::wasm_bindgen};
use web_sys::{DedicatedWorkerGlobalScope, MessageEvent, Response};

use crate::look::paint;
use pitch::art::paint::is_packed;

type Reply = (Array, Array);

async fn bytes_of(answer: Promise) -> Result<Uint8Array, JsValue> {
    let response: Response = answer.await?.dyn_into()?;
    if !response.ok() {
        return Err(response.url().into());
    }
    let buffer = response.array_buffer()?.await?;
    Ok(Uint8Array::new(&buffer))
}

fn text_of(value: &JsValue) -> Result<String, JsValue> {
    value
        .as_string()
        .ok_or_else(|| JsValue::from_str("A job needs texts"))
}

fn fetches(scope: &DedicatedWorkerGlobalScope, paths: &JsValue) -> Result<Vec<Promise>, JsValue> {
    let paths = Array::from(paths).into_iter();
    paths
        .map(|path| Ok(scope.fetch_with_str(&text_of(&path)?)))
        .collect()
}

fn is_layer(file: &Uint8Array) -> bool {
    is_packed(&file.subarray(0, 4).to_vec())
}

fn held() -> Result<f64, JsValue> {
    let memory: WebAssembly::Memory = wasm_bindgen::memory().dyn_into()?;
    let buffer: js_sys::ArrayBuffer = memory.buffer().dyn_into()?;
    Ok(f64::from(buffer.byte_length()))
}

async fn painted(scope: &DedicatedWorkerGlobalScope, job: &JsValue) -> Result<Reply, JsValue> {
    let job: &Array = job.dyn_ref().ok_or(JsValue::NULL)?;
    let look = text_of(&job.get(0))?;
    let (files, extras) = (fetches(scope, &job.get(1))?, fetches(scope, &job.get(2))?);
    let mut packed = Vec::new();
    for file in files {
        packed.push(bytes_of(file).await?);
    }
    for extra in extras {
        let extra = bytes_of(extra).await;
        packed.extend(extra.into_iter().filter(is_layer));
    }
    let painted = paint(&look, packed)?;
    let (pages, buffers) = (Array::new(), Array::new());
    for page in painted.pages() {
        buffers.push(&page.buffer());
        pages.push(&page);
    }
    let heights = Array::from_iter(painted.heights().into_iter().map(JsValue::from));
    let reply = Array::of5(
        &painted.width().into(),
        &heights,
        &pages,
        &painted.names().into(),
        &Int32Array::from(painted.rects().as_slice()),
    );
    reply.push(&held()?.into());
    Ok((reply, buffers))
}

async fn answer(scope: DedicatedWorkerGlobalScope, job: JsValue) {
    let sent = match painted(&scope, &job).await {
        Ok((reply, buffers)) => scope.post_message_with_transfer(&reply, &buffers),
        Err(reason) => scope.post_message(&JsString::from(reason)),
    };
    debug_assert!(sent.is_ok(), "A worker can answer its page");
}

#[wasm_bindgen]
pub fn serve() -> Result<(), JsValue> {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().dyn_into()?;
    let desk = scope.clone();
    let hear = Closure::<dyn FnMut(MessageEvent)>::new(move |event: MessageEvent| {
        spawn_local(answer(desk.clone(), event.data()));
    });
    scope.set_onmessage(Some(hear.into_js_value().unchecked_ref()));
    scope.post_message(&JsValue::NULL)
}
