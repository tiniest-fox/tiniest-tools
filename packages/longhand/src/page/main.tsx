import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'

// The page `longhand serve` serves; its shell holds one #root and nothing else.
const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<App />)
