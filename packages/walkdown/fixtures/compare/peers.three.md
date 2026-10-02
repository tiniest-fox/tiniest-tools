---
title: Three kinds of source sync each own their own schedule
line: Three peers and no winner, so the first stands on the left and a lens picks what faces it.
---

```yaml compare
options:
  - name: Feed
  - name: Sitemap
  - name: Upload
aspects:
  - name: Runs
    cells:
      - { verdict: hourly }
      - { verdict: nightly }
      - { verdict: on upload }
  - name: Reads
    cells:
      - { verdict: the feed, explanation: "RSS or Atom" }
      - { verdict: every page }
      - { verdict: the file }
```
