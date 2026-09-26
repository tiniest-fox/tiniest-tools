# Stacked diffs and patch series

The unit of review is the commit, not the branch.

## What it is

Work is split into small, dependent changes reviewed one at a time. Tools: Graphite, Meta's
ReviewStack, and a GitHub proposal. The Linux kernel adds a `PATCH 0/N` cover letter, requires
every patch to be bisectable, and puts fixes first. At Google, small changes get feedback in a
median of under an hour, against about five hours for large ones.

## Ideas for walkdown

- The kernel's cover letter is the nearest convention to a central claim.
- Stacking gives up one explanation of the whole, which is what a record provides.

## What people say

- It "falls apart if the author ever rebases" (mvdtnz), and loses the view of the whole series
  (jlokier) — [HN 37917559](https://news.ycombinator.com/item?id=37917559)
- Whether GitHub's proposal shipped is not established; the thread only announces it
  ([HN 46267618](https://news.ycombinator.com/item?id=46267618)).

## Sources

- [Gabbard, 2018](https://jg.gg/2018/09/29/stacked-diffs-versus-pull-requests/)
- [Graphite: stacked diffs](https://graphite.com/guides/stacked-diffs)
- [ReviewStack](https://sapling-scm.com/docs/addons/reviewstack/)
- [Kernel: submitting patches](https://docs.kernel.org/process/submitting-patches.html)
- [Sadowski et al., 2018](https://sback.it/publications/icse2018seip.pdf)
