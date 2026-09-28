---
title: The row measures itself instead of counting logos
line: Three logos fit at 1440px and stand still; five do not, and keep the marquee.
---

Whether the row scrolls is decided by measuring the loaded logo set against its
container, so the same component stands still on one page and scrolls on another.

```yaml gallery
groups:
  - name: Standing still
    caption: The set fits its container, so the row stands still and centred.
    shots:
      - label: associations · 1440
        src: shots/assoc.png
        alt: The /for/associations logo band alone at 1440px, standing still and centred, three logos on one line with no fade mask and no second copy of the set
        caption: The static state. Three logos fit in 944px of container, so the row does not scroll.
      - label: public-figures · 1440
        src: shots/pf.png
        alt: The /for/public-figures logo band at 1440px, Harbor Lane, North Fold and Kiln & Co standing still and centred on one line
        caption: >-
          The sibling page that also fits. On `main` this row scrolled; standing still is
          the change [the narrow case](#narrow) does not undo.
  - name: Scrolling
    caption: The set is wider than its container, so the row keeps the marquee.
    shots:
      - label: businesses · 1440
        src: shots/biz.png
        alt: The /for/businesses logo band at 1440px, mid-scroll, Copper Bell, Marlow Press, Tidewater, Fern & Field and a fifth logo entering under the right-hand fade
        caption: Five logos are wider than 944px, so this row keeps the marquee, the state it has on `main`.
      - label: businesses · 390
        src: shots/biz-390.png
        alt: The /for/businesses logo band mid-scroll, Copper Bell, Marlow Press and Tidewater on one line, the first and last cut by the fade mask
      - label: home · 1440
        src: shots/home.png
        alt: The homepage logo band at 1440px, mid-scroll, Harbor Lane, Kiln & Co, Open Ledger, Quiet Hours and Copper Bell on one line under the fade mask
        caption: Eight logos, still scrolling, unchanged from `main`.
```

The measurement repeats as the logo images arrive, since they carry no intrinsic size.
