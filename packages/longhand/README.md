# longhand

A read-only code browser that shows a checkout as documents. Comments written as markdown
read as prose: a file's `# Title`, its `## Regions`, a section for each top-level
declaration headed by its doc comment's first sentence, and every other comment as a note in
the margin beside the code it explains. A file's change reads the same way: only what
changed, under its headings, with code as an ordinary diff and a changed comment marked word
by word.

This package holds the two halves the browser is built on:

- **`longhand/read`**, for a server: TypeScript and CSS read by the comment convention,
  markdown files as pages, and anything else, JSON among it, as numbered, coloured code. It
  also diffs two texts of a file into a change, and says where a file breaks the
  convention, as warnings only.
- **`longhand/view`**, for a page: React components that draw what the reader made, and
  `longhand/view.css`, the one stylesheet they need.

longhand reads only. It edits nothing and opens no file anywhere.
