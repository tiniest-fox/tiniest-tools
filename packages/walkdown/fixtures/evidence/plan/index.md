---
kind: measured
title: The priority count reads 8 rows from the new index, in 1.4 ms cold
line: On the probe database with the page cache evicted, it reads 31 buffers and touches no heap.
claims:
  - plan.index
  - plan.origins
  - plan.time
---

The plan, as `EXPLAIN` printed it.

```yaml excerpt
src: captured
where: probe database · EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) · page cache evicted
lang: sql
text: |
  Aggregate (actual time=1.402..1.404 rows=1 loops=1)
    Buffers: shared read=31
    ->  Nested Loop (actual time=1.188..1.398 rows=8 loops=1)
          ->  Index Scan using index_tickets_on_org_priority on tickets (actual time=1.102..1.141 rows=8 loops=1)
                Index Cond: (organization_id = '5f0c2a17-…'::uuid)
                Buffers: shared read=7
          ->  Index Only Scan using ticket_sources_pkey on ticket_sources (actual time=0.030..0.031 rows=1 loops=8)
                Index Cond: (id = tickets.ticket_source_id)
                Heap Fetches: 0
                Buffers: shared read=24
  Planning Time: 0.188 ms
  Execution Time: 1.448 ms
annotations:
  - { lines: 4-6, claim: plan.index }
  - { lines: 7-10, claim: plan.origins }
  - { lines: 12, claim: plan.time }
how: One of six cold runs at 0%, 67% and 100% all-visible; the others ran 1.1–1.6 ms.
```
