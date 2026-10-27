---
name: longhand
description: Write comments in TypeScript and CSS by longhand's comment convention, so the file reads as a document in longhand's browser — a `#` title, `##` regions, a doc comment heading each declaration, other comments as margin notes. Use when writing or editing comments in a .ts, .tsx or .css file in a repository that uses longhand, when asked to make a file read well in longhand, or when `longhand check` reports warnings.
---

# longhand

longhand is a read-only browser that shows a checkout as documents. It reads a TypeScript or
CSS file's comments as markdown and lays the file out from them. A person reads the code there,
in the working tree or as the branch's change, while you write it. It redraws as you save.

The comments you write are what that document says. Write them as you would anyway, by the
repository's own rules about what a comment is for. This skill says only where each comment
goes, and how longhand reads it there.

## Words

| word | meaning |
|---|---|
| title | the file's one `#` heading, at the top |
| region | a `##` heading, with the prose under it as its intro; it groups what follows until the next |
| section | a top-level declaration that heads its own part of the page: its doc comment's first sentence is the heading, the rest is prose above the code |
| doc comment | the comment directly above a declaration, with no blank line between |
| margin note | a comment drawn beside the code it is about, rather than in the page's prose |
| constants | a run of top-level values that are not functions or classes, drawn together as one block of code |

## The convention in TypeScript

```ts
// # The annotated overlay
//
// Lines with notes beside them, each note level with its first line.

import { useState } from 'react'

// ## Layout
//
// How wide each column is, and how the rows sit.

/** The lines' width beside their rows. */
const LINES_W = 560
const GUTTER = 24 // the room the wires cross

/**
 * Where each row sits. A row that would overlap the one above is pushed down.
 *
 * Only the first may rise over the top.
 */
export function place(notes: readonly number[]): number[] {
  // Each row starts where the last one ended.
  let floor = 0
  return notes.map((n) => {
    const t = Math.max(floor, n) // never above the floor
    floor = t + GUTTER
    return t
  })
}
```

- **The title** is a top-level comment whose first line is `# Title`. One per file; the prose
  under it is the file's introduction. A file with none is headed by its name.
- **A region** is a top-level comment whose first line is `## Heading`. Write `## `, never
  `#region`. The prose under the heading is the region's intro; its first sentence is what the
  outline shows under the region's name, so make that sentence say what the region holds.
- **A section** is a top-level function, class, interface, type alias, or a `const` or `let`
  holding a function or class. Its doc comment's **first sentence is its heading**: write it as
  a heading a reader scans, short and complete. The rest of the doc is the prose under it, and
  is markdown: paragraphs, lists, `code`, fenced blocks. A section with no doc comment is headed
  by its name, and `check` warns.
- **A constant** is any other top-level `const` or `let`. Constants run together as one block
  of code; each one's doc comment is a margin note beside it. A constant never gets a section.
- **The doc comment must touch the declaration.** A blank line between them makes the comment
  free-standing prose instead, and `check` warns.
- **A free-standing top-level comment** with no heading reads as prose between the code.
- **Inside a body** — a function's, a class's — every comment is a margin note: a whole-line
  comment over the statement after it, an end-of-line comment beside its line. A doc comment on
  a class's method is a margin note too: only top-level declarations are sections.
- `//` and `/** */` both work. A run of `//` lines reads as one comment.

## The convention in CSS

```css
/* # The document view */

/* ## Layout
 *
 * How the page sits in its column. */

/* The page's measure, and the margin the notes stand in. */
.lh-page {
  --lh-measure: 68ch;
}
.lh-inner {
  max-width: 1240px;
}
```

- `/* # Title */` is the title and `/* ## Heading */` starts a region, as in TypeScript.
- **A rule with a comment directly above it is a section**, and that comment is its prose.
- Uncommented rules run together as code under the section or region before them.

## What is not read

Markdown files draw as pages, as they are. JSON and every other file draw as numbered code. A
TypeScript or CSS file that does not parse draws as numbered code, and `check` says so.

## Checking

```bash
longhand check                 # the files changed since the merge base with main
longhand check src/read        # every file under a folder, or name files
longhand check --json
```

`check` reports where a file breaks the convention, as warnings in the usual report form. It
**always exits zero**: every file still draws, and each warning says how it draws instead. Run
it after writing comments, and fix what it reports in files you wrote.

## Seeing it

`longhand serve` runs the browser over the checkout. The person usually has it open already;
leave it to them unless they ask you to start it.
