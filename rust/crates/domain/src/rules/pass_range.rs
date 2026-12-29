use crate::{square::Square, words::words};

words!(PassType { QuickPass = "Quick Pass", ShortPass = "Short Pass", LongPass = "Long Pass", LongBomb = "Long Bomb" });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PassRange {
    pub kind: PassType,
    pub modifier: i32,
}

const RULER_RADIUS: i32 = 13;

static PASSING_ARRAY: [&[u8; 27]; 27] = [
    b"XXXXXXXXXXX33333XXXXXXXXXXX",
    b"XXXXXXXX33333333333XXXXXXXX",
    b"XXXXXX333333333333333XXXXXX",
    b"XXXXX33333222222233333XXXXX",
    b"XXXX3333222222222223333XXXX",
    b"XXX333322222222222223333XXX",
    b"XX33332222222222222223333XX",
    b"XX33322222111111122222333XX",
    b"X3332222211111111122222333X",
    b"X3332222111111111112222333X",
    b"X3322221111100011111222233X",
    b"333222211110000011112222333",
    b"333222211100000001112222333",
    b"333222211100000001112222333",
    b"333222211100000001112222333",
    b"333222211110000011112222333",
    b"X3322221111100011111222233X",
    b"X3332222111111111112222333X",
    b"X3332222211111111122222333X",
    b"XX33322222111111122222333XX",
    b"XX33332222222222222223333XX",
    b"XXX333322222222222223333XXX",
    b"XXXX3333222222222223333XXXX",
    b"XXXXX33333222222233333XXXXX",
    b"XXXXXX333333333333333XXXXXX",
    b"XXXXXXXX33333333333XXXXXXXX",
    b"XXXXXXXXXXX33333XXXXXXXXXXX",
];

#[must_use]
pub const fn pass_range(kind: PassType) -> PassRange {
    PassRange {
        kind,
        modifier: match kind {
            PassType::QuickPass => 0,
            PassType::ShortPass => -1,
            PassType::LongPass => -2,
            PassType::LongBomb => -3,
        },
    }
}

fn place(delta: i32) -> Option<usize> {
    usize::try_from(delta.saturating_add(RULER_RADIUS)).ok()
}

#[must_use]
pub fn range_value(from: Square, to: Square) -> Option<PassType> {
    if from == to {
        return None;
    }
    let row = PASSING_ARRAY.get(place(to.row() - from.row())?)?;
    match row.get(place(to.column() - from.column())?)? {
        b'0' => Some(PassType::QuickPass),
        b'1' => Some(PassType::ShortPass),
        b'2' => Some(PassType::LongPass),
        b'3' => Some(PassType::LongBomb),
        _ => None,
    }
}
