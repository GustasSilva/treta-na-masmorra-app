import '@fontsource-variable/atkinson-hyperlegible-next'
import '@fontsource/londrina-solid/400.css'
import '@fontsource/londrina-solid/900.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { replaceMissingDrawings } from './drawings.ts'
import './styles.css'

replaceMissingDrawings()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
