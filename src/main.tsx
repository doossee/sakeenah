import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/latin-700.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/amiri/arabic-400.css'
import './theme.css'
import { App } from './App'
import { syncFromCloud } from './lib/store'
import { initTelegram } from './lib/telegram'

// the Telegram script loads async: start without it, then hook in once it is there
initTelegram()
window.addEventListener('load', () => {
  initTelegram()
  void syncFromCloud()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
