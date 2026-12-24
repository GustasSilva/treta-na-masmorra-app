import '@fontsource-variable/atkinson-hyperlegible-next'
import '@fontsource-variable/grenze-gotisch'
import '@fontsource/alegreya-sc/900.css'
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
