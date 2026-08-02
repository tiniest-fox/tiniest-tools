# TODO

Things noticed while using atelier that atelier should fix. One heading each; delete an
entry when it ships, and move it into `docs/` instead if it turns into a real decision.

## `--scope` should crop to any tag, not only a declared scope

`atelier shot <ref> --scope <name>` is the cheapest look the tool has — in the
`atelier-icon` round it cost ~200 tokens against ~1,500 for the full sheet, a 7×
difference on a check that gets run dozens of times a round. But the only sanctioned way
to mark a crop region is `data-atelier`, and `checkScopes` treats every tag that is not
also a declared control scope as a problem:

    app/lib/validate.ts:222   data-atelier="mark" is not a declared scope

So pointing a screenshot at a region costs you an invented knob group. In that round the
specimen chrome wanted to crop to the hero icon and to the wordmark lockup — neither of
which is a thing anyone tweaks, and neither of which should appear in the panel. The
warning fired on every variant, on every shot, for the whole round.

It is only a warning: the crop is produced and the PNG is written. That is arguably worse
than failing, because the useful thing works while telling you off for doing it.

**The two concepts are not the same and should stop sharing an attribute.** A *scope* is a
panel section and must exist on screen. A *crop target* is somewhere to aim a camera. The
first implies the second; the second implies nothing.

Two ways out:

1. **Drop the tag-with-no-scope check.** The reverse check — `scope "x" has no
   data-atelier="x" on screen` — already catches the typo case, since a misspelled tag
   leaves its scope untagged and that still fires. What is lost is catching a tag you
   *meant* to be a scope and never declared, which is a much rarer mistake than the one
   the rule currently punishes. Cheapest fix, one deletion.
2. **Give crop targets their own attribute** — `data-atelier-crop="hero"` — and have
   `--scope` accept either. Keeps both checks honest at the cost of a second concept in
   the skill.

Recommend 1. If 2, `--scope` is then the wrong flag name for what it mostly does.

Either way `templates/SKILL.md` needs a line under the `--scope` row of the looking table
saying what you are allowed to tag, because right now it teaches `--scope` as the cheap
look and teaches `data-atelier` as a scope-only obligation, and never reconciles them.

## The seed variant teaches percentage padding, which breaks nested specimens

Cost a full round of screenshots to find. A tile drawn as
`{ width: size, height: size, padding: '19%' }` looks correct in isolation and correct in
a flex column that shrink-wraps it — percentage padding resolves against the *containing
block's* width, which in that case is the element's own. Put the same tile inside anything
wider (a 218px mock tab strip) and the padding resolves against the parent: 41px of
padding inside a 16px box, content box collapses to zero, and the component renders as a
correctly-coloured empty square. It reads as "the mark failed to draw", not as a layout
bug, so the hunt starts in the wrong place.

The seed variant leans on `%` and `em` freely, which is right for a page and wrong for
anything that gets composed at several sizes. A sentence in the skill's rules — *a
specimen that renders itself at more than one size should compute from the size, not from
a percentage* — would have saved the round. Small, but it is exactly the class of thing
`templates/SKILL.md` is supposed to carry.
