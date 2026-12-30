use std::{
    cell::RefCell,
    collections::VecDeque,
    rc::{Rc, Weak},
};

use js_sys::Array;
use pitch::{show::PaintJob, tasks::Moment};
use wasm_bindgen::{JsCast as _, JsValue, closure::Closure};
use web_sys::{Event, MessageEvent, Worker, WorkerOptions, WorkerType};

pub(super) type Wake = Rc<dyn Fn()>;

const SCRIPT: &str = "/rust/painter-worker.js";
const MOST_WORKERS: usize = 3;
const MOST_MEMORY: f64 = 64.0 * 1024.0 * 1024.0;
const MEMORY: u32 = 5;

pub(super) struct Reply {
    pub(super) arrived: Moment,
    answer: RefCell<JsValue>,
    wake: Wake,
}

struct Order {
    job: Array,
    reply: Rc<Reply>,
}

#[derive(Default)]
enum Duty {
    #[default]
    Starting,
    Free,
    Painting(Rc<Reply>),
}

struct Hand {
    id: u32,
    worker: Worker,
    duty: Duty,
    _hear: Closure<dyn FnMut(MessageEvent)>,
    _fail: Closure<dyn FnMut(Event)>,
}

#[derive(Default)]
struct Pool {
    hands: Vec<Hand>,
    queue: VecDeque<Order>,
    last_id: u32,
    is_broken: bool,
}

#[derive(Default)]
pub(super) struct Painters(Rc<RefCell<Pool>>);

impl Reply {
    pub(super) fn take(&self) -> JsValue {
        self.answer.take()
    }

    fn give(&self, answer: JsValue) {
        self.answer.replace(answer);
        self.arrived.fire();
        (self.wake)();
    }
}

impl Drop for Hand {
    fn drop(&mut self) {
        self.worker.terminate();
    }
}

fn job_of(job: &PaintJob) -> Array {
    let texts = |texts: &[String]| Array::from_iter(texts.iter().map(JsValue::from));
    let (files, extras) = (texts(&job.files), texts(&job.extras));
    Array::of3(&JsValue::from(&job.look), &files, &extras)
}

fn most_workers() -> usize {
    let cores = web_sys::window().map_or(2.0, |window| window.navigator().hardware_concurrency());
    let spare = pitch::maths::whole(cores - 1.0);
    usize::try_from(spare).map_or(1, |spare| spare.clamp(1, MOST_WORKERS))
}

fn hired(pool: &Weak<RefCell<Pool>>, id: u32) -> Result<Hand, JsValue> {
    let options = WorkerOptions::new();
    options.set_type(WorkerType::Module);
    let worker = Worker::new_with_options(SCRIPT, &options)?;
    let (hearing, failing) = (Weak::clone(pool), Weak::clone(pool));
    let hear = Closure::<dyn FnMut(MessageEvent)>::new(move |event: MessageEvent| {
        if let Some(pool) = hearing.upgrade() {
            let answer = event.data();
            if answer.as_bool() == Some(false) {
                lose_hand(&pool, id);
            } else {
                take_answer(&pool, id, answer);
            }
        }
    });
    let fail = Closure::<dyn FnMut(Event)>::new(move |_| {
        if let Some(pool) = failing.upgrade() {
            lose_hand(&pool, id);
        }
    });
    worker.set_onmessage(Some(hear.as_ref().unchecked_ref()));
    worker.set_onerror(Some(fail.as_ref().unchecked_ref()));
    Ok(Hand {
        id,
        worker,
        duty: Duty::Starting,
        _hear: hear,
        _fail: fail,
    })
}

fn is_heavy(answer: &JsValue) -> bool {
    let parts: Option<&Array> = answer.dyn_ref();
    let memory = parts.and_then(|parts| parts.get(MEMORY).as_f64());
    memory.is_some_and(|memory| memory > MOST_MEMORY)
}

fn take_answer(pool: &Rc<RefCell<Pool>>, id: u32, answer: JsValue) {
    let mut now = pool.borrow_mut();
    let Some(place) = now.hands.iter().position(|hand| hand.id == id) else {
        return;
    };
    let is_heavy = is_heavy(&answer);
    let hand = now.hands.get_mut(place);
    let duty = hand.map(|hand| std::mem::replace(&mut hand.duty, Duty::Free));
    if is_heavy {
        now.hands.remove(place);
    }
    now.share_out(&Rc::downgrade(pool));
    drop(now);
    if let Some(Duty::Painting(reply)) = duty {
        reply.give(answer);
    }
}

fn lose_hand(pool: &Rc<RefCell<Pool>>, id: u32) {
    let mut now = pool.borrow_mut();
    let Some(place) = now.hands.iter().position(|hand| hand.id == id) else {
        return;
    };
    let mut lost = now.hands.remove(place);
    now.is_broken |= matches!(lost.duty, Duty::Starting);
    let waiting = if now.is_broken {
        std::mem::take(&mut now.queue)
    } else {
        VecDeque::new()
    };
    now.share_out(&Rc::downgrade(pool));
    drop(now);
    if let Duty::Painting(reply) = std::mem::take(&mut lost.duty) {
        reply.give(JsValue::NULL);
    }
    for order in waiting {
        order.reply.give(JsValue::NULL);
    }
}

impl Pool {
    fn share_out(&mut self, me: &Weak<RefCell<Self>>) {
        for hand in &mut self.hands {
            if !matches!(hand.duty, Duty::Free) {
                continue;
            }
            let Some(order) = self.queue.pop_front() else {
                break;
            };
            if hand.worker.post_message(&order.job).is_ok() {
                hand.duty = Duty::Painting(order.reply);
            } else {
                order.reply.give(JsValue::NULL);
            }
        }
        self.hire(me);
        let is_done = self.queue.is_empty()
            && self
                .hands
                .iter()
                .all(|hand| matches!(hand.duty, Duty::Free));
        if is_done {
            self.hands.clear();
        }
    }

    fn hire(&mut self, me: &Weak<RefCell<Self>>) {
        let starting = |hands: &[Hand]| {
            let starting = hands
                .iter()
                .filter(|hand| matches!(hand.duty, Duty::Starting));
            starting.count()
        };
        while self.hands.len() < most_workers() && starting(&self.hands) < self.queue.len() {
            self.last_id += 1;
            let Ok(hand) = hired(me, self.last_id) else {
                self.is_broken = true;
                for waiting in self.queue.drain(..) {
                    waiting.reply.give(JsValue::NULL);
                }
                return;
            };
            self.hands.push(hand);
        }
    }
}

impl Painters {
    pub(super) fn order(&self, job: &PaintJob, wake: Wake) -> Option<Rc<Reply>> {
        let mut pool = self.0.borrow_mut();
        if pool.is_broken {
            return None;
        }
        let reply = Rc::new(Reply {
            arrived: Moment::new(),
            answer: RefCell::default(),
            wake,
        });
        pool.queue.push_back(Order {
            job: job_of(job),
            reply: Rc::clone(&reply),
        });
        pool.share_out(&Rc::downgrade(&self.0));
        Some(reply)
    }

    pub(super) fn stop(&self) {
        let mut pool = self.0.borrow_mut();
        pool.hands.clear();
        pool.queue.clear();
    }
}
