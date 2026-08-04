# Dark is a knob a design declares, or it is nothing

*July 2026 — built; the theme toggle removed.* One durable fact underneath it:
`prefers-color-scheme` cannot be emulated from page JavaScript, so a chrome-level toggle
could never have shown a design what a real dark environment does.

The worked example is `.atelier/2026-07/manifest-check/2026-08-02-v6`, force-added for this
reason.

25. **The theme toggle is gone. Dark is a knob a design declares, or it is nothing.**

    CW's reading, and it is right: the toggle implied every design has a dark mode, and
    a knob is the cheaper surface for the ones that actually do. What the review turned
    up is that it was worse than an over-reach — it was three separate untruths stacked.

    **The chrome can never drive `prefers-color-scheme`, and never could.** `applyTheme`
    set `.dark` and `color-scheme` on the frame root. Verified against the running dev
    server: with `theme=dark`, `matchMedia('(prefers-color-scheme: dark)').matches` is
    `false`. That query is emulable only through DevTools or CDP, never from page JS. So
    a design written the media-query way had no dark state anyone could look at, and no
    amount of work inside `app/` was going to change that. **This is the load-bearing
    fact**: it is why the answer is deletion rather than a better toggle.

    **`atelier shot` disagreed with the gallery.** `shot` reaches the frame through
    Playwright's `colorScheme` context option, which *is* real emulation — so under the
    review loop both mechanisms fired and in dev only one did. Same design, two paths,
    two pictures, and the one an agent saw was the one the user could not reproduce.

    **And the class half was broken too, for exactly one commit.** `41a1e8b`'s
    variant→design rename swept a Tailwind at-rule name: `@custom-variant dark (…)` in
    `src/vite/config.ts` became `@custom-design`, which Tailwind does not know, so `dark:`
    silently fell back to `prefers-color-scheme` — false in the frame. The toggle was
    inert for every Tailwind design at the moment it was removed. Noted so nobody
    re-derives it from a confusing archive; the rule is restored, because it is now the
    mechanism a *design* uses.

    So `.dark` stays and changes hands. `@custom-variant dark (&:where(.dark, .dark *))`
    matches descendants, so a design with a dark knob puts the class on its own root and
    the harness has no opinion at all. Which is the general principle underneath this
    entry, and the one CW named when the same question came up for `shot`: **`--theme dark`
    was privileging one configuration switch over every other, and `--set` is already the
    general form.** `--set dark=true` needed no code — `parseSetValue` coerces booleans —
    and `--sweep dark=false,true` gives one labelled sheet with the pair side by side,
    which is strictly better than the two files `--theme` produced. `--theme` is gone.

    **The bezel is the one real cost, and it is a convention rather than machinery.** A
    widget's `pad` is painted by the harness, which has never heard of the design's knob,
    so a design that turns its own background dark would sit in a white bezel. Rejected
    letting the design push a ground up over the protocol: that is a message type and a
    re-layout path for a case with four designs in it. The rule is `pad: 0` — own your
    background, own your padding — written down in `templates/SKILL.md`.

    Gone with it: `Prefs.theme`, the `atelier:theme` message, `applyTheme`, the
    `?theme=` frame param, `data-design-theme`, the `sun`/`moon` glyphs, and the dark
    half of `--design-surface`, which is now one colour. `surface.css` survives on its
    other justification, which is untouched — an iframe whose `color-scheme` differs
    from its embedder gets an opaque UA canvas, so the frame must paint explicitly and
    the two documents must agree on what. One accidental win: `Thumb` no longer forces
    every preview to render live, because there is no dark index to be wrong for.

