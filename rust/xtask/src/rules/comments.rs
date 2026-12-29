use proc_macro2::{Delimiter, TokenStream, TokenTree};

use crate::{finding::Finding, source::SourceFile};

struct Scan<'a> {
    text: &'a str,
    end: usize,
    lines: Vec<usize>,
}

impl Scan<'_> {
    fn is_comment(&self, start: usize, end: usize) -> bool {
        let text = self.text.get(start..end).unwrap_or_default().trim_start();
        text.starts_with("//") || text.starts_with("/*")
    }

    fn token(&mut self, span: proc_macro2::Span) {
        let range = span.byte_range();
        if self.is_comment(self.end, range.start) || self.is_comment(range.start, range.end) {
            self.lines.push(span.start().line);
        }
        self.end = self.end.max(range.end);
    }

    fn stream(&mut self, stream: TokenStream) {
        for tree in stream {
            match tree {
                TokenTree::Group(group) if group.delimiter() != Delimiter::None => {
                    self.token(group.span_open());
                    self.stream(group.stream());
                    self.token(group.span_close());
                }
                TokenTree::Group(group) => self.stream(group.stream()),
                TokenTree::Ident(ident) => self.token(ident.span()),
                TokenTree::Punct(punct) => self.token(punct.span()),
                TokenTree::Literal(literal) => self.token(literal.span()),
            }
        }
    }
}

pub(crate) fn findings(file: &SourceFile) -> Vec<Finding> {
    let mut scan = Scan {
        text: &file.text,
        end: 0,
        lines: Vec::new(),
    };
    if let Ok(stream) = file.text.parse() {
        scan.stream(stream);
    }
    if scan.is_comment(scan.end, file.text.len()) {
        scan.lines.push(file.text.lines().count());
    }
    scan.lines.dedup();
    scan.lines
        .into_iter()
        .map(|line| Finding {
            path: file.path.clone(),
            line,
            rule: "no-comments",
            message: "Delete the comment here. Rename or extract until the code says it."
                .to_owned(),
        })
        .collect()
}
