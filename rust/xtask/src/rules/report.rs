use crate::{finding::Finding, source::SourceFile};

pub(super) struct Report<'a> {
    pub(super) file: &'a SourceFile,
    pub(super) found: Vec<Finding>,
}

impl<'a> Report<'a> {
    pub(super) fn new(file: &'a SourceFile) -> Self {
        Self {
            file,
            found: Vec::new(),
        }
    }

    pub(super) fn add(&mut self, line: usize, rule: &'static str, message: String) {
        self.found.push(Finding {
            path: self.file.path.clone(),
            line,
            rule,
            message,
        });
    }
}
