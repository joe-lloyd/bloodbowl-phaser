use core::{
    future::poll_fn,
    pin::pin,
    task::{Context, Poll},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Winner {
    First,
    Second,
}

pub async fn race(first: impl Future<Output = ()>, second: impl Future<Output = ()>) -> Winner {
    let mut first = pin!(first);
    let mut second = pin!(second);
    poll_fn(|context: &mut Context<'_>| {
        if first.as_mut().poll(context).is_ready() {
            return Poll::Ready(Winner::First);
        }
        second.as_mut().poll(context).map(|()| Winner::Second)
    })
    .await
}
