# longhand

A read-only code browser that shows a checkout as documents. Comments written as markdown
read as prose: a file's `# Title`, its `## Regions`, a section for each top-level
declaration headed by its doc comment's first sentence, and every other comment as a note in
the margin beside the code it explains. A file's change reads the same way: only what
changed, under its headings, with code as an ordinary diff and a changed comment marked word
by word.

This package holds the browser, its commands, and the two halves the browser is built on:

- **`longhand serve`** runs the browser over a checkout: a jump box, the file tree, the
  outline, and each file as it stands or as its change since the merge base with `main`,
  drawn again as it is saved. **`longhand check`** says where files break the convention,
  as warnings that never fail it, and **`longhand init`** installs the skill that teaches
  agents the convention.
- **`longhand/read`**, for a server: TypeScript and CSS read by the comment convention,
  markdown files as pages, and anything else, JSON among it, as numbered, coloured code. It
  also diffs two texts of a file into a change, and says where a file breaks the
  convention, as warnings only.
- **`longhand/view`**, for a page: React components that draw what the reader made, and
  `longhand/view.css`, the one stylesheet they need.

longhand reads only. It edits nothing and opens no file anywhere.

`docs/setup.md` says what longhand needs before it runs, how to install it and the ways it
runs.
