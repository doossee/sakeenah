import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/latin-700.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/amiri/arabic-400.css'
import './theme.css'
import { App } from './App'
import { startContent } from './lib/content'
import { syncFromCloud } from './lib/store'
import { initTelegram } from './lib/telegram'

startContent()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// the Telegram script loads async: hook in now if it is there, else once the page has loaded
const hook = () => {
  initTelegram()
  void syncFromCloud()
}
hook()
window.addEventListener('load', hook)
