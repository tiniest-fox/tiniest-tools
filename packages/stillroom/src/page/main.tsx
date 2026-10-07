import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'
import { Index } from './index.tsx'

// The page `stillroom open` serves; its shell holds one #root and nothing else. The root says
// whether this is the index of every experiment, or one experiment with that index above it.
const root = document.getElementById('root')
if (root !== null)
  createRoot(root).render(
    root.dataset['view'] === 'index' ? (
      <Index />
    ) : (
      <App indexed={root.dataset['indexed'] === 'true'} />
    ),
  )
