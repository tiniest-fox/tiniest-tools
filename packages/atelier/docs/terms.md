# Terms

**Updated 2026-08-04.** One word per thing, so the code, the chrome and
`templates/skill/` read as one vocabulary. Anything in `.atelier/` older than this date
may use different words, and may not render against today's harness.

## The hierarchy

Four levels, and each is a different unit of choice:

| | in the chrome | in the code | what it is | you keep |
|---|---|---|---|---|
| **study** | "Studies", "Study" | `Study` | a named design question, returned to over time | — |
| **round** | "Rounds", `v1` | `Round` | one attempt at it — a set of designs made together | — |
| **design** | "Designs" | `Design` | one `.tsx` file: one position, with a name, a claim and an argument | one |
| **specimen** | the caption on each paper | `Specimen` | one framed thing a design draws | all, or one |

Read the last column downward. A study and a round are containers and you keep neither. A
**design** is what you choose between — that is what a round's grid is for. A **specimen**
is what a design produces, and whether you keep all of them or one depends on what the
design is doing:

- **inventory** — one thing under every input it has to survive: a field at rest, focused,
  in error, disabled; a mark at six sizes; a fluid row at three widths. All of them
  survive, and the set is the deliverable. Nothing is being chosen.
- **comparison** — three treatments of the same control, the members being *candidates*.
  One survives. Name the knobs belonging to each with `scopes`, so the handoff can be
  narrowed to the winner.

Nothing in the code distinguishes those, and nothing needs to: the difference is what you
do next, not what the harness draws. Both are first-class — an inventory is not a
comparison that failed to pick a winner — and `scopes` is the only thing that tells them
apart on the page.

*Study* is meant in the atelier sense — preparatory work toward a finished piece, made
repeatedly and kept. That is what `.atelier/` holds.

## Frames

What a design is *sized by*, declared as `meta.frame`. It decides which of the two focus
screens draws it, and there is no third answer.

| | |
|---|---|
| **page** | takes its width from the chrome — viewport presets, zoom, fit, no caption. A whole screen, or how one responds across sizes. The default |
| **widget** | takes its width from the design — a declared width and ground, no viewport. A part, shown at a width you choose |

The width is the only real difference, and the choice is a judgement about what is being
looked at rather than a fact about the component. A fluid part is still a widget: you pick
a width so there is something to look at, the way you pick a ground. Responsiveness is one
reason to want a page, not the definition of one.

A page goes to the **stage**, where Viewport, Zoom and Fit mean something. A widget goes to
the **specimen sheet**: true size, with its claim and its argument on the canvas beside it.
A page gets no caption — it fills its frame, and there is no margin to put one in that is
not taken from the design.

**Ground** is the colour behind a widget, declared as `frame.ground`. Omit it and the
harness paints its own product surface rather than a colour the design chose — deliberately
not a hard-coded white, so that the one place the surface is defined stays the only place.
It is one colour, not two: the gallery has no theme, so nothing about a design changes with
the chrome's palette or the machine's. A design for which dark is part of the question
declares a knob for it and takes `pad: 0`, because the padding around a widget is painted
by the harness and cannot follow a knob. See `templates/skill/SKILL.md`.

**Widget and specimen are not synonyms.** A widget is the *scale*; a specimen is one
*exhibit* of it. Four states of one field are four specimens of one widget, not four
widgets. Every specimen is a widget — `frame: 'page'` on one is an error, because a page has
no width of its own for the sheet to use — and every widget is drawn as a specimen cell,
since a design with no `specimens` export is a set of one. They pick out the same things on
screen and answer different questions about them.

## Screens

| | in the code | address | |
|---|---|---|---|
| **collection** | `index` | a bare URL | every study there is. Where the tool starts and returns to |
| **grid** | `grid` | `?p=<round>` | the round's designs — name, claim, argument, thumbnail. The *reading* surface |
| **focus · stage** | `focus` | `?d=<design>` | one page at a chosen viewport and zoom |
| **focus · sheet** | `focus` | `?d=<design>` | a design's specimens at true size under one panel. The *examining* surface |

The collection is **`index`** in code — `Screen = 'index'`, `StudiesIndex`, `.at-index` —
and that is deliberate rather than a leftover: *collection* is what it holds and what the
header cell says, *index* is what a list view is called. Focus is one `Screen` and two
pictures; which you get is decided by `meta.frame`, not by the URL.

Both refs are loose — `?p=checkout` is that study's newest round, `?d=ledger` is a design by
name — and both are rewritten to full ids once the page loads. `?s=` carries a specific set
of knob values.

Inside a frame, `?i=<specimen>` names one specimen. The chrome has no equivalent, because a
specimen is not something you focus.

## What a design exports

| | |
|---|---|
| `default` | the component. One widget, or one page |
| `specimens` | several framed things instead of a default export |
| `controls` | the knob manifest — one level deep; a nested object is a **scope** |
| `meta` | `name`, `claim`, `why`, `frame`, `minWidth`, `desktopOnly` |

A **scope** is a named part of a design: a panel section, and a `data-atelier="<name>"` in
the markup, checked in both directions. A scope is not a knob — it holds them, and
`sectionsOf` counts what is inside. A scope is not a specimen either, though a specimen may
claim one.
