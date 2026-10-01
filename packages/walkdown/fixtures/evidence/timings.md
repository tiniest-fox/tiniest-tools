---
kind: measured
title: The dated Orders filter and the priority count now start from an index
line: Each slow query was timed before and after on the database named in its row.
---

```yaml table
data: data/timings.csv
note: "full data: every query measured on this branch"
chart: { kind: bar, series: [before_ms, after_ms], scale: log }
caption: Tickets is the probe database; its production time is unmeasured until the index exists there.
```
