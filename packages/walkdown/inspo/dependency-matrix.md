# Dependency matrices and levelized rows (NDepend, Structure101)

Dependencies as a matrix, or as rows where any upward edge is a violation.

## What it is

NDepend (about €399 a seat a year) says of its own graph that past a point it is "completely
un-readable", while the matrix "scales better". Structure101 places items in rows so that any
upward edge shows as a violation; it has been withdrawn since Sonar bought it.

## Ideas for walkdown

- Rows by level, with anything pointing upward flagged: close to how rank places stations on
  Split's map, with loops as the exception.
- A matrix gives up node-link drawing.

## What people say

- Matrices are criticised as hard to read —
  [DZone](https://dzone.com/articles/dependency-structure-matrix-for-software-architect)
  (search snippet only)

## Sources

- [NDepend: DSM](https://www.ndepend.com/docs/dependency-structure-matrix-dsm)
- [Structure101: levelized structure map](https://www.sonarsource.com/structure101/docs/java/studio/Content/restructure101/lsm.html)
- [Structure101 at Sonar](https://www.sonarsource.com/structure101/)
