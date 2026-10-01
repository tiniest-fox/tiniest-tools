---
kind: measured
title: One unreachable host became one Sentry event per document per night
line: The first issue stopped when its host recovered; the next day a different host went down and the second took over.
---

```yaml table
data: data/sentry-daily.csv
note: "full data: Sentry event counts per day, 09-17 to 09-28"
chart: { kind: line, series: [APP-1F3, APP-1F9] }
```
