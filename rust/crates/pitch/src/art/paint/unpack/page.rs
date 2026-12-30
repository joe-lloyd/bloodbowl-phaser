const BLOCK: usize = 16;

pub(super) const SPARE: usize = 2 * BLOCK;

pub(super) struct Page<'a> {
    pub(super) out: &'a mut [u8],
    pub(super) at: usize,
    pub(super) fresh: &'a [u8],
    pub(super) left: usize,
}

impl Page<'_> {
    #[inline]
    pub(super) fn literals(&mut self, length: usize) -> Option<()> {
        self.left = self.left.checked_sub(length)?;
        let to = self.out.get_mut(self.at..)?;
        if length <= BLOCK
            && let (Some(to), Some(from)) =
                (to.first_chunk_mut(), self.fresh.first_chunk::<BLOCK>())
        {
            *to = *from;
        } else {
            to.get_mut(..length)?
                .copy_from_slice(self.fresh.get(..length)?);
        }
        self.fresh = self.fresh.get(length..)?;
        self.at = self.at.wrapping_add(length);
        Some(())
    }

    #[inline]
    pub(super) fn copy(&mut self, reach: usize, length: usize) -> Option<()> {
        let start = self.at.checked_sub(reach)?;
        let blocks = length.div_ceil(BLOCK);
        if reach < blocks.wrapping_mul(BLOCK) {
            return self.repeat(start, reach, length);
        }
        let (before, after) = self.out.split_at_mut_checked(self.at)?;
        let from = before.get(start..)?.as_chunks::<BLOCK>().0.get(..blocks)?;
        let to = after.as_chunks_mut::<BLOCK>().0.get_mut(..blocks)?;
        for (to, from) in to.iter_mut().zip(from) {
            *to = *from;
        }
        self.at = self.at.wrapping_add(length);
        Some(())
    }

    fn repeat(&mut self, start: usize, reach: usize, length: usize) -> Option<()> {
        let end = self.at.checked_add(length)?;
        if reach == 0 || end > self.out.len() {
            return None;
        }
        while self.at < end {
            let piece = (self.at - start).min(end - self.at);
            self.out.copy_within(start..start + piece, self.at);
            self.at += piece;
        }
        Some(())
    }

    pub(super) fn finish(&mut self) -> Option<()> {
        self.literals(self.left)
    }
}
