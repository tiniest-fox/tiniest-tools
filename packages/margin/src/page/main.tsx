import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'

// The page `margin review` serves; its shell holds one #root and the run's token.
const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<App />)
