use std::{
    cell::RefCell,
    pin::Pin,
    rc::Rc,
    task::{Context, Poll, Waker},
};

use js_sys::Promise;
use wasm_bindgen::{JsValue, closure::Closure};

type Answer = Result<JsValue, JsValue>;
type Settle = Closure<dyn FnMut(JsValue)>;

#[derive(Default)]
struct Letter {
    answer: Option<Answer>,
    reader: Option<Waker>,
}

pub(super) struct Answered {
    letter: Rc<RefCell<Letter>>,
    _settle: [Settle; 2],
}

impl Answered {
    pub(super) fn new(promise: &Promise, wake: &Rc<dyn Fn()>) -> Self {
        let letter = Rc::<RefCell<Letter>>::default();
        let settle = |keep: fn(JsValue) -> Answer| {
            let (letter, wake) = (Rc::clone(&letter), Rc::clone(wake));
            Closure::<dyn FnMut(JsValue)>::new(move |value| {
                let mut letter = letter.borrow_mut();
                letter.answer = Some(keep(value));
                if let Some(reader) = letter.reader.take() {
                    reader.wake();
                }
                drop(letter);
                wake();
            })
        };
        let settles = [settle(Ok), settle(Err)];
        let [arrived, failed] = &settles;
        let chained = promise.then2(arrived, failed);
        drop(chained);
        Self {
            letter,
            _settle: settles,
        }
    }
}

impl Future for Answered {
    type Output = Answer;

    fn poll(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<Answer> {
        let mut letter = self.letter.borrow_mut();
        if let Some(answer) = letter.answer.take() {
            return Poll::Ready(answer);
        }
        letter.reader = Some(context.waker().clone());
        Poll::Pending
    }
}
