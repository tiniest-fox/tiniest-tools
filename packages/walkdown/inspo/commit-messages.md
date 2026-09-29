# Commit messages as the narrative

The history itself explains the code: blame leads to the commit that says why.

## What it is

Mislav Marohnić's "Every line of code is always documented": blame on an odd line leads to the
commit that explains it. "Telling stories through your commits" (Lead Dev, 2016) argues for
shaping a branch's commits into a story.

## Ideas for walkdown

- The story is carried by commits, so it costs rewriting history for each change and does not
  survive squash-merge workflows. walkdown carries it in a record beside the merged commit.

## What people say

- [HN 7202146](https://news.ycombinator.com/item?id=7202146)
- [Lobsters](https://lobste.rs/s/mwoxoe/)

## Sources

- [mislav.net, 2014](https://mislav.net/2014/02/hidden-documentation/)
- [Telling stories through your commits](https://blog.mocoso.co.uk/posts/talks/telling-stories-through-your-commits/)

See also [stacked-diffs.md](stacked-diffs.md).
