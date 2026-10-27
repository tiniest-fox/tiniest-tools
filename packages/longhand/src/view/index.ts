// # The view
//
// The document view, for a host's page: a file as a document (`DocView`) and a file's change
// (`DiffView`), each drawn from the model the reader (`longhand/read`) makes on a server and
// sends as JSON. A host imports `longhand/view.css` beside it.

export { DiffView } from './diff.tsx'
export { DocView } from './document.tsx'
export type { Doc, DocDiff, OutlineEntry } from '../read/model.ts'
export { outlineOf } from '../read/model.ts'
