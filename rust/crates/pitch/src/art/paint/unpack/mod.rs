mod bits;
mod huffman;
mod page;
mod sequences;
mod states;

use alloc::{vec, vec::Vec};

use bits::size;
use huffman::Huffman;
use page::{Page, SPARE};
use sequences::Sequences;

const MAGIC: [u8; 4] = [0x28, 0xb5, 0x2f, 0xfd];
const MOST_IN_BLOCK: usize = 128 * 1024;
const HAS_ONE_SEGMENT: u8 = 0x20;
const HAS_DICTIONARY: u8 = 0x03;

pub(super) struct Unpacker<'a> {
    input: &'a [u8],
    output: Vec<u8>,
    at: usize,
    total: usize,
    written: Vec<u8>,
    huffman: Option<Huffman>,
    sequences: Sequences,
}

struct Header {
    kind: u8,
    streams: usize,
    unpacked: usize,
    packed: usize,
}

fn total_of(kind: u8, data: &[u8]) -> Option<(usize, &[u8])> {
    let length = match kind >> 6 {
        0 => usize::from(kind & HAS_ONE_SEGMENT != 0),
        power => 1 << power,
    };
    let (bytes, rest) = data.split_at_checked(length)?;
    let extra = if length == 2 { 256 } else { 0 };
    let total = bytes.iter().rev().try_fold(0_usize, |total, byte| {
        total.checked_mul(256)?.checked_add(usize::from(*byte))
    })?;
    (length > 0).then_some((total + extra, rest))
}

fn plain_header(data: &[u8]) -> Option<(Header, &[u8])> {
    let first = *data.first()?;
    let (length, shift) = match (first >> 2) & 3 {
        1 => (2, 4),
        3 => (3, 4),
        _ => (1, 3),
    };
    let (bytes, rest) = data.split_at_checked(length)?;
    let unpacked = little(bytes) >> shift;
    let kind = first & 3;
    let packed = if kind == 0 { size(unpacked) } else { 1 };
    let header = Header {
        kind,
        streams: 1,
        unpacked: size(unpacked),
        packed,
    };
    Some((header, rest))
}

fn little(bytes: &[u8]) -> u32 {
    let shifted = (0..32).step_by(8).zip(bytes);
    shifted.fold(0, |sum, (shift, byte)| sum | u32::from(*byte) << shift)
}

fn packed_header(data: &[u8]) -> Option<(Header, &[u8])> {
    let first = *data.first()?;
    let (length, width, streams) = match (first >> 2) & 3 {
        0 => (3, 10, 1),
        1 => (3, 10, 4),
        2 => (4, 14, 4),
        _ => (5, 18, 4),
    };
    let (bytes, rest) = data.split_at_checked(length)?;
    let mut word = [0; 8];
    word.get_mut(..length)?.copy_from_slice(bytes);
    let word = u64::from_le_bytes(word) >> 4;
    let part = |shift: u32| size(bits::low_word(word >> shift) & ((1 << width) - 1));
    let header = Header {
        kind: first & 3,
        streams,
        unpacked: part(0),
        packed: part(width),
    };
    Some((header, rest))
}

impl<'a> Unpacker<'a> {
    pub(super) fn new(packed: &'a [u8]) -> Option<Self> {
        let (kind, rest) = packed.strip_prefix(&MAGIC)?.split_first()?;
        if kind & HAS_DICTIONARY != 0 {
            return None;
        }
        let window = usize::from(kind & HAS_ONE_SEGMENT == 0);
        let (total, input) = total_of(*kind, rest.get(window..)?)?;
        Some(Self {
            input,
            output: Vec::new(),
            at: 0,
            total,
            written: vec![0; MOST_IN_BLOCK + SPARE],
            huffman: None,
            sequences: Sequences::new(),
        })
    }

    pub(super) const fn total(&self) -> usize {
        self.total
    }

    pub(super) fn up_to(&mut self, wanted: usize) -> Option<&[u8]> {
        let wanted = wanted.min(self.total);
        let room = self.total.min(wanted + MOST_IN_BLOCK) + SPARE;
        if self.output.len() < room {
            self.output.reserve_exact(room - self.output.len());
            self.output.resize(room, 0);
        }
        while self.at < wanted {
            self.block()?;
        }
        self.output.get(..self.at)
    }

    pub(super) fn into_bytes(mut self, length: usize) -> Vec<u8> {
        self.output.truncate(length.min(self.at));
        self.output
    }

    fn block(&mut self) -> Option<()> {
        let (head, rest) = self.input.split_first_chunk::<3>()?;
        let head = little(head);
        let (kind, length) = ((head >> 1) & 3, size(head >> 3));
        let taken = if kind == 1 { 1 } else { length };
        let (data, rest) = rest.split_at_checked(taken)?;
        self.input = rest;
        match kind {
            0 => self.put(length)?.copy_from_slice(data),
            1 => self.put(length)?.fill(*data.first()?),
            2 => self.compressed(data)?,
            _ => return None,
        }
        Some(())
    }

    fn put(&mut self, length: usize) -> Option<&mut [u8]> {
        let start = self.at;
        self.at = start.checked_add(length)?;
        self.output.get_mut(start..self.at)
    }

    fn compressed(&mut self, data: &'a [u8]) -> Option<()> {
        let is_plain = data.first()? & 3 < 2;
        let (header, rest) = if is_plain {
            plain_header(data)?
        } else {
            packed_header(data)?
        };
        let (packed, sequences) = rest.split_at_checked(header.packed)?;
        let left = header.unpacked;
        let fresh = if header.kind == 0 {
            rest
        } else {
            self.write(&header, packed)?;
            self.written.as_slice()
        };
        let mut page = Page {
            out: &mut self.output,
            at: self.at,
            fresh,
            left,
        };
        self.sequences.play(sequences, &mut page)?;
        page.finish()?;
        self.at = page.at;
        Some(())
    }

    fn write(&mut self, header: &Header, packed: &[u8]) -> Option<()> {
        let out = self.written.get_mut(..header.unpacked)?;
        if header.kind == 1 {
            out.fill(*packed.first()?);
            return Some(());
        }
        let mut streams = packed;
        if header.kind == 2 {
            let (huffman, rest) = Huffman::read(packed)?;
            self.huffman = Some(huffman);
            streams = rest;
        }
        let huffman = self.huffman.as_ref()?;
        if header.streams == 1 {
            huffman.one_stream(streams, out)
        } else {
            huffman.four_streams(streams, out)
        }
    }
}
